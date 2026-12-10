// AVISO DE PAGO DE MERCADO PAGO (webhook).
// Se despliega junto con mp-create-preference y una compra de prueba (ver docs/equipo-ia/al_publicar.md).
// Reglas:
//  1. Una orden 'completed' no retrocede por un aviso, y solo el mismo pago que la completó puede cambiarla.
//  2. El paso a 'completed' es atómico (update condicionado): el stock se descuenta una sola vez,
//     aunque Mercado Pago repita el aviso o lleguen dos al mismo tiempo.
//  3. Solo se completa si el pago es en CLP y por un monto >= al total de la orden; si no, queda en
//     'processing' con review_reason para que Emir lo revise.
//  4. Un reembolso o contracargo del mismo pago pasa la orden a 'refunded' (el stock lo repone Emir a mano).
//  5. Si al confirmar el pago la pieza ya no tenía stock, la orden queda marcada para avisar al cliente.
// El estado del pago se lee siempre desde la API de Mercado Pago con nuestra clave; la firma x-signature
// se valida cuando existe MP_WEBHOOK_SECRET (configurarlo en Supabase Secrets).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { descontarPedido, reservaEnRevision } from "../_shared/reserva.ts";
import { enviarConfirmacion } from "../_shared/confirmacion.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const MP_ACCESS_TOKEN = Deno.env.get("MP_ACCESS_TOKEN")!;
const MP_WEBHOOK_SECRET = Deno.env.get("MP_WEBHOOK_SECRET") ?? "";

function getServiceRoleKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  const raw = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed[0].api_key ?? parsed[0].secret ?? String(parsed[0]);
      if (parsed && typeof parsed === "object") { const vals = Object.values(parsed); if (vals.length > 0) return String(vals[0]); }
    } catch (_e) { /* sigue */ }
  }
  throw new Error("No service role key available");
}

// Firma de Mercado Pago: header x-signature "ts=...,v1=..." sobre "id:{data.id};request-id:{x-request-id};ts:{ts};"
async function verifyMpSignature(req: Request, dataId: string): Promise<boolean> {
  if (!MP_WEBHOOK_SECRET) {
    console.warn("MP_WEBHOOK_SECRET no configurado: firma no validada; el estado se toma de la API de Mercado Pago.");
    return true;
  }
  const sigHeader = req.headers.get("x-signature") ?? "";
  const requestId = req.headers.get("x-request-id") ?? "";
  if (!sigHeader || !requestId || !dataId) return false;
  const parts: Record<string, string> = {};
  for (const kv of sigHeader.split(",")) { const [k, v] = kv.split("="); if (k && v) parts[k.trim()] = v.trim(); }
  const ts = parts["ts"], v1 = parts["v1"];
  if (!ts || !v1) return false;
  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${ts};`;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(MP_WEBHOOK_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(manifest)));
  const hex = Array.from(sig).map((b) => b.toString(16).padStart(2, "0")).join("");
  if (hex.length !== v1.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ v1.charCodeAt(i);
  return diff === 0;
}

const clp = (n: number) => "$" + Math.round(Number(n) || 0).toLocaleString("es-CL");

// Aviso por Telegram (mismo bot y variables que Webpay: TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID).
async function notify(text: string): Promise<void> {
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
function mapMpStatusToOrderStatus(mpStatus: string): string {
  switch (mpStatus) {
    case "approved": return "completed";
    case "in_process": case "authorized": return "processing";
    case "rejected": case "cancelled": return "cancelled";
    case "refunded": case "charged_back": return "refunded";
    default: return "pending";
  }
}

// El stock no se reserva al crear el link de pago: dos personas pueden pagar la misma pieza única.
// Si al confirmar el pago ya no queda stock, la orden queda marcada para que Emir devuelva o reemplace.
async function decrementStockForOrder(supabase: ReturnType<typeof createClient>, orderId: string | number): Promise<{ lineas: string[]; faltan: string[] }> {
  const { data: items, error } = await supabase.from("order_items").select("product_id, sku, name, quantity").eq("order_id", orderId);
  if (error) { console.error("decrementStockForOrder: no se pudo leer order_items", JSON.stringify({ orderId, error })); return { lineas: ["(no se pudieron leer las piezas: revisar la orden)"], faltan: [] }; }
  const faltan: string[] = [];
  const lineas = (items ?? []).map((i) => `• ${i.quantity} × ${i.name || i.sku} (${i.sku})`);
  // Motor de reservas (si la migración está aplicada): todas las piezas o ninguna, respetando reservas
  // vigentes de otros pedidos y ventas manuales. Si no existe, se usa el descuento ítem por ítem de abajo.
  const central = await descontarPedido(supabase, orderId);
  if (central) {
    faltan.push(...central.faltan);
  } else {
  // Baja de stock ATÓMICA: el mismo primitivo condicional que usa Webpay (try_decrement_product_stock
  // hace UPDATE ... WHERE stock >= qty y devuelve true solo si afectó 1 fila). Así, si dos pagos por la
  // misma pieza única llegan a la vez, el segundo recibe false y se marca en `faltan` para que Emir
  // devuelva o reemplace. El decrement_product_stock anterior (greatest(stock-qty,0), sin condición) con
  // una lectura previa en otra consulta dejaba pasar la doble venta concurrente sin avisar.
  for (const item of items ?? []) {
    if (!item.product_id || !item.quantity) continue;
    const { data: ok, error: rpcErr } = await supabase.rpc("try_decrement_product_stock", { p_product_id: item.product_id, p_qty: item.quantity });
    if (rpcErr || ok !== true) {
      faltan.push(String(item.sku || item.product_id));
      console.error("decrementStockForOrder: sin stock o error", JSON.stringify({ orderId, sku: item.sku, error: rpcErr }));
    }
  }
  }
  if (faltan.length) {
    console.error("mp-webhook: pagada sin stock", JSON.stringify({ orderId, faltan }));
    await supabase.from("orders").update({ review_reason: "Pagada sin stock (otra venta se adelantó): " + faltan.join(", ") + ". Avisar al cliente y devolver o reemplazar." }).eq("id", orderId);
  }
  return { lineas, faltan };
}

// Mercado Pago necesita un 200 rápido y reintenta si no lo recibe: siempre se responde 200 (salvo firma inválida).
Deno.serve(async (req: Request) => {
  try {
    const url = new URL(req.url);
    let paymentId = url.searchParams.get("id") || url.searchParams.get("data.id");
    let topic = url.searchParams.get("type") || url.searchParams.get("topic");
    if (req.method === "POST") {
      const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
      const data = b?.data as Record<string, unknown> | undefined;
      paymentId = paymentId || (data?.id as string) || (b?.id as string);
      topic = topic || (b?.type as string) || (b?.topic as string);
    }
    if (!paymentId || (topic && topic !== "payment") || !/^\d{1,20}$/.test(String(paymentId))) return new Response("ok", { status: 200 });

    if (!(await verifyMpSignature(req, String(paymentId)))) {
      console.error("mp-webhook: firma x-signature inválida", paymentId);
      return new Response("Forbidden", { status: 403 });
    }

    const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, { headers: { Authorization: `Bearer ${MP_ACCESS_TOKEN}` } });
    if (!mpRes.ok) { console.error("MP payment fetch failed", mpRes.status); return new Response("ok", { status: 200 }); }
    const payment = await mpRes.json();
    const orderId = payment.external_reference;
    if (!orderId) return new Response("ok", { status: 200 });

    const supabase = createClient(SUPABASE_URL, getServiceRoleKey(), { auth: { persistSession: false } });
    const { data: order, error: fetchErr } = await supabase.from("orders").select("id, status, total, currency, mp_payment_id, review_reason").eq("id", orderId).single();
    if (fetchErr || !order) { console.error("mp-webhook: orden no encontrada", JSON.stringify({ orderId })); return new Response("ok", { status: 200 }); }

    const pid = String(payment.id);
    let nuevo = mapMpStatusToOrderStatus(payment.status);

    // 1. Una orden completada solo la puede cambiar el mismo pago, y solo hacia 'refunded'.
    if (order.status === "completed") {
      if (order.mp_payment_id && order.mp_payment_id !== pid) { console.warn("mp-webhook: aviso de otro pago sobre orden completada; se ignora", JSON.stringify({ orderId, pid })); return new Response("ok", { status: 200 }); }
      if (nuevo !== "refunded") { await supabase.from("orders").update({ mp_payment_status: payment.status }).eq("id", orderId); return new Response("ok", { status: 200 }); }
      const { data: rf } = await supabase.from("orders").update({ status: "refunded", mp_payment_status: payment.status, review_reason: "Mercado Pago: " + payment.status + " (revisar stock y devolución)" }).eq("id", orderId).eq("status", "completed").select("id");
      if (rf && rf.length) await notify(`⚠️ Mercado Pago: pedido #${orderId} ${payment.status === "charged_back" ? "con CONTRACARGO" : "reembolsado"} (pago ${pid}). Revisar la devolución y reponer el stock a mano.`);
      return new Response("ok", { status: 200 });
    }
    if (order.status === "refunded") return new Response("ok", { status: 200 });

    // 3. Monto y moneda antes de completar.
    if (nuevo === "completed") {
      const monto = Number(payment.transaction_amount), total = Number(order.total);
      const moneda = String(payment.currency_id || "").toUpperCase();
      if (moneda !== "CLP" || !(monto >= total - 1)) {
        const motivo = `Mercado Pago aprobó ${moneda} ${monto} y la orden es por ${total}: revisar`;
        await supabase.from("orders").update({ status: "processing", mp_payment_id: pid, mp_payment_status: payment.status, review_reason: motivo }).eq("id", orderId).neq("status", "completed");
        if (order.review_reason !== motivo) await notify(`🚨 Mercado Pago: pedido #${orderId} aprobado por ${moneda} ${monto} pero la orden es por ${clp(total)}. No despachar sin revisar.`);
        console.error("mp-webhook: monto o moneda no calzan", JSON.stringify({ orderId, monto, total, moneda }));
        return new Response("ok", { status: 200 });
      }
      // 2. Paso atómico a 'completed': si dos avisos llegan juntos, solo uno descuenta stock.
      const { data: claim, error: e1 } = await supabase.from("orders")
        .update({ status: "completed", mp_payment_id: pid, mp_payment_status: payment.status })
        .eq("id", orderId).neq("status", "completed").select("id");
      if (e1) { console.error("mp-webhook: no se pudo completar", JSON.stringify({ orderId, e1 })); return new Response("ok", { status: 200 }); }
      if (claim && claim.length) {
        const r = await decrementStockForOrder(supabase, orderId);
        await notify(`✅ Venta web pagada (Mercado Pago) #${orderId} por ${clp(monto)}\n${r.lineas.join("\n")}` +
          (r.faltan.length ? `\n🚨 SIN STOCK: ${r.faltan.join(", ")}. Avisar al cliente y devolver o reemplazar.` : "") + `\nPago ${pid}`);
        // Confirmación escrita (no bloquea ni altera el pago; sin secretos de Brevo no hace nada).
        try { await enviarConfirmacion(supabase, orderId, "mercadopago"); } catch (_e) { /* best effort */ }
      }
      return new Response("ok", { status: 200 });
    }

    // Pendiente, en proceso o rechazado (la orden no estaba completada).
    await supabase.from("orders").update({ mp_payment_id: pid, mp_payment_status: payment.status, status: nuevo }).eq("id", orderId).neq("status", "completed");
    // Pago en revisión en Mercado Pago: la pieza no se libera por vencimiento hasta saber si se cobró.
    if (nuevo === "processing") await reservaEnRevision(supabase, orderId, `Mercado Pago ${payment.status}`);
    return new Response("ok", { status: 200 });
  } catch (err) {
    console.error("fatal", err instanceof Error ? err.message : String(err));
    return new Response("ok", { status: 200 });
  }
});
