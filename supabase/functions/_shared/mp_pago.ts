// Procesar un pago de Mercado Pago sobre su orden. Lo usan el aviso (mp-webhook) y el
// conciliador (mp-reconcile), para que los dos apliquen exactamente las mismas reglas:
//  1. Una orden 'completed' no retrocede por un aviso, y solo el mismo pago que la completó puede cambiarla.
//  2. El paso a 'completed' es atómico (update condicionado): el stock se descuenta una sola vez,
//     aunque el pago se procese varias veces o lleguen dos avisos al mismo tiempo.
//  3. Solo se completa si el pago es en CLP y por un monto >= al total de la orden; si no, queda en
//     'processing' con review_reason para que Emir lo revise.
//  4. Un reembolso o contracargo del mismo pago pasa la orden a 'refunded' (el stock lo repone Emir a mano).
//  5. Si al confirmar el pago la pieza ya no tenía stock, la orden queda marcada para avisar al cliente.
// `payment` siempre debe venir de la API de Mercado Pago leída con nuestra clave, nunca del cuerpo de un aviso.
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { descontarPedido, liberarPedido, reservaEnRevision } from "./reserva.ts";

export type PagoMp = { id: number | string; status: string; transaction_amount: number; currency_id: string; external_reference?: string | null };
export type ResultadoPago = "completada" | "revision_monto" | "reembolsada" | "ignorada" | "actualizada" | "sin_orden" | "error";

export const clp = (n: number) => "$" + Math.round(Number(n) || 0).toLocaleString("es-CL");

// Aviso por Telegram (mismo bot y variables que Webpay: TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID).
export async function notify(text: string): Promise<void> {
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "", chat = Deno.env.get("TELEGRAM_CHAT_ID") ?? "";
  if (!token || !chat) { console.error("notify: Telegram no configurado. Mensaje:", text); return; }
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }), signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) console.error("notify: Telegram respondió", r.status);
  } catch (e) { console.error("notify: fallo Telegram", String(e), "Mensaje:", text); }
}

// orders.status acepta: pending, processing, completed, cancelled, refunded.
export function mapMpStatusToOrderStatus(mpStatus: string): string {
  switch (mpStatus) {
    case "approved": return "completed";
    case "in_process": case "authorized": return "processing";
    case "rejected": case "cancelled": return "cancelled";
    case "refunded": case "charged_back": return "refunded";
    default: return "pending";
  }
}

// Regla 3 como función pura (la usa también el informe en seco del conciliador).
export function montoCalza(payment: PagoMp, total: number): boolean {
  const moneda = String(payment.currency_id || "").toUpperCase();
  return moneda === "CLP" && Number(payment.transaction_amount) >= Number(total) - 1;
}

// El stock no se reserva al crear el link de pago: dos personas pueden pagar la misma pieza única.
// Si al confirmar el pago ya no queda stock, la orden queda marcada para que Emir devuelva o reemplace.
async function decrementStockForOrder(supabase: SupabaseClient, orderId: string | number): Promise<{ lineas: string[]; faltan: string[] }> {
  const { data: items, error } = await supabase.from("order_items").select("product_id, sku, name, quantity").eq("order_id", orderId);
  if (error) { console.error("decrementStockForOrder: no se pudo leer order_items", JSON.stringify({ orderId, error })); return { lineas: ["(no se pudieron leer las piezas: revisar la orden)"], faltan: [] }; }
  const faltan: string[] = [];
  const lineas = (items ?? []).map((i: any) => `• ${i.quantity} × ${i.name || i.sku} (${i.sku})`);
  // Motor de reservas (si la migración está aplicada): todas las piezas o ninguna, respetando reservas
  // vigentes de otros pedidos y ventas manuales. Si no existe, se usa el descuento ítem por ítem de abajo.
  const central = await descontarPedido(supabase, orderId);
  if (central) {
    faltan.push(...central.faltan);
  } else {
    // Baja de stock ATÓMICA: try_decrement_product_stock hace UPDATE ... WHERE stock >= qty y devuelve
    // true solo si afectó 1 fila. Si dos pagos por la misma pieza única llegan a la vez, el segundo
    // recibe false y se marca en `faltan` para que Emir devuelva o reemplace.
    for (const item of (items ?? []) as any[]) {
      if (!item.product_id || !item.quantity) continue;
      const { data: ok, error: rpcErr } = await supabase.rpc("try_decrement_product_stock", { p_product_id: item.product_id, p_qty: item.quantity });
      if (rpcErr || ok !== true) {
        faltan.push(String(item.sku || item.product_id));
        console.error("decrementStockForOrder: sin stock o error", JSON.stringify({ orderId, sku: item.sku, error: rpcErr }));
      }
    }
  }
  if (faltan.length) {
    console.error("mp-pago: pagada sin stock", JSON.stringify({ orderId, faltan }));
    await supabase.from("orders").update({ review_reason: "Pagada sin stock (otra venta se adelantó): " + faltan.join(", ") + ". Avisar al cliente y devolver o reemplazar." }).eq("id", orderId);
  }
  return { lineas, faltan };
}

export async function procesarPagoMp(supabase: SupabaseClient, payment: PagoMp): Promise<ResultadoPago> {
  const orderId = payment.external_reference;
  if (!orderId) return "sin_orden";
  const { data: order, error: fetchErr } = await supabase.from("orders").select("id, status, total, currency, mp_payment_id, review_reason").eq("id", orderId).single();
  if (fetchErr || !order) { console.error("mp-pago: orden no encontrada", JSON.stringify({ orderId })); return "sin_orden"; }

  const pid = String(payment.id);
  const nuevo = mapMpStatusToOrderStatus(payment.status);

  // 1. Una orden completada solo la puede cambiar el mismo pago, y solo hacia 'refunded'.
  if (order.status === "completed") {
    if (order.mp_payment_id && order.mp_payment_id !== pid) { console.warn("mp-pago: pago distinto sobre orden completada; se ignora", JSON.stringify({ orderId, pid })); return "ignorada"; }
    if (nuevo !== "refunded") { await supabase.from("orders").update({ mp_payment_status: payment.status }).eq("id", orderId); return "ignorada"; }
    const { data: rf } = await supabase.from("orders").update({ status: "refunded", mp_payment_status: payment.status, review_reason: "Mercado Pago: " + payment.status + " (revisar stock y devolución)" }).eq("id", orderId).eq("status", "completed").select("id");
    if (rf && rf.length) await notify(`⚠️ Mercado Pago: pedido #${orderId} ${payment.status === "charged_back" ? "con CONTRACARGO" : "reembolsado"} (pago ${pid}). Revisar la devolución y reponer el stock a mano.`);
    return "reembolsada";
  }
  if (order.status === "refunded") return "ignorada";

  // 3. Monto y moneda antes de completar.
  if (nuevo === "completed") {
    const monto = Number(payment.transaction_amount), total = Number(order.total);
    const moneda = String(payment.currency_id || "").toUpperCase();
    if (!montoCalza(payment, total)) {
      // Ya marcada en revisión por este mismo pago: no se pisa la nota de Emir ni se repite la alerta.
      if (order.status === "processing" && order.mp_payment_id === pid) return "revision_monto";
      const motivo = `Mercado Pago aprobó ${moneda} ${monto} y la orden es por ${total}: revisar`;
      await supabase.from("orders").update({ status: "processing", mp_payment_id: pid, mp_payment_status: payment.status, review_reason: motivo }).eq("id", orderId).neq("status", "completed");
      if (order.review_reason !== motivo) await notify(`🚨 Mercado Pago: pedido #${orderId} aprobado por ${moneda} ${monto} pero la orden es por ${clp(total)}. No despachar sin revisar.`);
      console.error("mp-pago: monto o moneda no calzan", JSON.stringify({ orderId, monto, total, moneda }));
      return "revision_monto";
    }
    // 2. Paso atómico a 'completed': si dos procesos llegan juntos, solo uno descuenta stock.
    const { data: claim, error: e1 } = await supabase.from("orders")
      .update({ status: "completed", mp_payment_id: pid, mp_payment_status: payment.status })
      .eq("id", orderId).neq("status", "completed").select("id");
    if (e1) { console.error("mp-pago: no se pudo completar", JSON.stringify({ orderId, e1 })); return "error"; }
    if (claim && claim.length) {
      const r = await decrementStockForOrder(supabase, orderId);
      await notify(`✅ Venta web pagada (Mercado Pago) #${orderId} por ${clp(monto)}\n${r.lineas.join("\n")}` +
        (r.faltan.length ? `\n🚨 SIN STOCK: ${r.faltan.join(", ")}. Avisar al cliente y devolver o reemplazar.` : "") + `\nPago ${pid}`);
      return "completada";
    }
    return "ignorada";
  }

  // Pendiente, en proceso o rechazado (la orden no estaba completada).
  await supabase.from("orders").update({ mp_payment_id: pid, mp_payment_status: payment.status, status: nuevo }).eq("id", orderId).neq("status", "completed");
  // Pago en revisión en Mercado Pago: la pieza no se libera por vencimiento hasta saber si se cobró.
  if (nuevo === "processing") await reservaEnRevision(supabase, orderId, `Mercado Pago ${payment.status}`);
  // Rechazado, cancelado o reembolsado sin haberse completado: la pieza vuelve a la venta.
  // Sin esto, una reserva que quedó "en revisión" por un pago in_process no vencería nunca.
  if (nuevo === "cancelled" || nuevo === "refunded") await liberarPedido(supabase, orderId, "cancelada", `Mercado Pago ${payment.status}`);
  return "actualizada";
}
