import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";

/**
 * Confirmación escrita de la compra a distancia (Ley 19.496, art. 12 A): correo al cliente con el
 * pedido, el medio de pago y las condiciones que aceptó. Un solo mecanismo para Webpay, Mercado Pago
 * y cualquier otro canal que marque el pedido como pagado.
 *
 * PREPARADO, NO ACTIVO: solo envía si existen los secretos BREVO_API_KEY y CONFIRM_FROM_EMAIL.
 * Reglas:
 *  - Nunca toca status, stock ni montos: una falla del correo no afecta el pago ni el pedido.
 *  - Idempotente: si ya figura "enviado", no vuelve a enviar.
 *  - Sin duplicados en paralelo: antes de enviar "reserva" el envío con un update condicionado
 *    (solo gana quien ve el mismo notes que leyó). Si dos avisos llegan juntos, uno solo envía.
 *  - Reintentos controlados: máximo MAX_INTENTOS; cada intento queda registrado en notes.
 *  - Datos personales: el registro guarda solo estado, id del mensaje, versión y fechas; el correo
 *    del comprador no se copia a notes ni a logs.
 */
export const CONDICIONES_VERSION = "2026-12-09-provisional";
export const MAX_INTENTOS = 3;
const ENVIO_COLGADO_MS = 10 * 60 * 1000; // un "enviando" más viejo que esto se considera caído

const CONDICIONES_HTML = `
<ul>
<li>Repuesto original <b>usado</b>, en el estado informado en la ficha, las fotos, el video y el chat.</li>
<li><b>Derecho a retracto:</b> 10 días desde la recepción, devolviendo la pieza sin instalar ni usar más allá de su inspección y con su embalaje en buen estado. Las exclusiones legales que apliquen a una pieza se informan antes del pago.</li>
<li>Piezas mecánicas, de carrocería e interior: 7 días de garantía de funcionamiento. Piezas eléctricas y electrónicas: se prueban antes de la entrega y se envía el video de la prueba.</li>
<li>El retracto es independiente de las garantías legales o voluntarias.</li>
<li>Condiciones completas: <a href="https://desarmaduriasaravia.cl/garantias">desarmaduriasaravia.cl/garantias</a></li>
</ul>`;

const MEDIO: Record<string, string> = { webpay: "Webpay (tarjeta)", mercadopago: "Mercado Pago" };

type Registro = { estado: "enviando" | "enviado" | "error"; intentos: number; message_id?: string | null; version: string; medio_pago: string; at: string; error?: string };
export type ResultadoConfirmacion = "enviado" | "ya_enviado" | "omitido" | "en_curso" | "agotado" | "error";

function esc(s: unknown) {
  return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
}

function leerNotes(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try { const v = JSON.parse(raw); return v && typeof v === "object" ? v : { notas_previas: raw }; } catch { return { notas_previas: raw }; }
}

/** Datos de condiciones aceptadas para guardar en notes al crear el pedido (Webpay y Mercado Pago). */
export function condicionesAceptadas(input: unknown) {
  const c = (input ?? {}) as { version?: unknown; aceptadas?: unknown };
  return {
    version: String(c.version ?? "sin-version").slice(0, 40),
    aceptadas: c.aceptadas === true,
    registradas_at: new Date().toISOString(),
  };
}

export async function enviarConfirmacion(supabase: SupabaseClient, orderId: number, medioPago: string): Promise<ResultadoConfirmacion> {
  const key = Deno.env.get("BREVO_API_KEY");
  const from = Deno.env.get("CONFIRM_FROM_EMAIL");
  if (!key || !from) return "omitido";
  try {
    const { data: order } = await supabase.from("orders").select("id, status, total, notes, customer_id").eq("id", orderId).single();
    if (!order || order.status !== "completed") return "omitido"; // solo pedidos pagados
    const notes = leerNotes(order.notes);
    const prev = notes.confirmacion_escrita as Registro | undefined;
    if (prev?.estado === "enviado") return "ya_enviado";
    if (prev?.estado === "enviando" && Date.now() - Date.parse(prev.at) < ENVIO_COLGADO_MS) return "en_curso";
    const intentos = (prev?.intentos ?? 0) + 1;
    if (intentos > MAX_INTENTOS) return "agotado";

    // Reserva del envío: update condicionado al notes leído. Si otro proceso escribió antes, no enviamos.
    const reservando: Registro = { estado: "enviando", intentos, version: CONDICIONES_VERSION, medio_pago: medioPago, at: new Date().toISOString() };
    const notesReserva = JSON.stringify({ ...notes, confirmacion_escrita: reservando });
    let q = supabase.from("orders").update({ notes: notesReserva }).eq("id", orderId);
    q = order.notes === null ? q.is("notes", null) : q.eq("notes", order.notes);
    const { data: claim, error: claimErr } = await q.select("id");
    if (claimErr || !claim || claim.length === 0) return "en_curso";

    const { data: cust } = await supabase.from("customers").select("email").eq("id", order.customer_id).single();
    const { data: items } = await supabase.from("order_items").select("sku, name, quantity").eq("order_id", orderId);
    const aceptadas = notes.condiciones as { version?: string; registradas_at?: string } | undefined;

    let final: Registro;
    if (!cust?.email) {
      final = { ...reservando, estado: "error", error: "pedido sin correo" };
    } else {
      const filas = (items ?? []).map((i) => `<li>${esc(i.quantity)}× ${esc(i.name)} (${esc(i.sku)})</li>`).join("");
      const html = `<p>Gracias por su compra en Desarmaduría Saravia.</p>
<p><b>Pedido #${esc(order.id)}</b> · Total $${Number(order.total).toLocaleString("es-CL")} · Pagado con ${esc(MEDIO[medioPago] ?? medioPago)}</p><ul>${filas}</ul>
<p><b>Condiciones de su compra</b> (versión ${esc(aceptadas?.version ?? CONDICIONES_VERSION)}${aceptadas?.registradas_at ? `, aceptadas el ${esc(new Date(aceptadas.registradas_at).toLocaleString("es-CL", { timeZone: "America/Santiago" }))}` : ""}):</p>${CONDICIONES_HTML}
<p>Desarmaduría Saravia · Av. Lo Blanco 1072, La Pintana, Santiago · WhatsApp +56 9 5381 7335 · desarmaduriasaravia.cl</p>
<p>Guarde este correo como confirmación escrita de su compra.</p>`;
      let res: Response | null = null;
      let out: { messageId?: string; message?: string } = {};
      try {
        res = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({
            sender: { name: "Desarmaduría Saravia", email: from },
            to: [{ email: cust.email }],
            subject: `Confirmación de su compra #${order.id} — Desarmaduría Saravia`,
            htmlContent: html,
          }),
        });
        out = await res.json().catch(() => ({}));
      } catch (e) {
        out = { message: String(e).slice(0, 120) };
      }
      final = res?.ok
        ? { ...reservando, estado: "enviado", message_id: out.messageId ?? null }
        : { ...reservando, estado: "error", error: `brevo ${res?.status ?? "sin respuesta"}: ${String(out.message ?? "").slice(0, 120)}` };
    }
    await supabase.from("orders").update({ notes: JSON.stringify({ ...notes, confirmacion_escrita: final }) }).eq("id", orderId).eq("notes", notesReserva);
    return final.estado === "enviado" ? "enviado" : "error";
  } catch (_e) {
    return "error";
  }
}

/** Reintento controlado de confirmaciones fallidas (lo llama el reconciliador que ya existe). */
export async function reintentarConfirmaciones(supabase: SupabaseClient, limite = 10): Promise<number> {
  if (!Deno.env.get("BREVO_API_KEY") || !Deno.env.get("CONFIRM_FROM_EMAIL")) return 0;
  const desde = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
  const { data } = await supabase.from("orders").select("id, payment_method, notes").eq("status", "completed").gte("created_at", desde).limit(200);
  let n = 0;
  for (const o of data ?? []) {
    if (n >= limite) break;
    const reg = leerNotes(o.notes).confirmacion_escrita as Registro | undefined;
    if (reg?.estado === "enviado") continue;
    if ((reg?.intentos ?? 0) >= MAX_INTENTOS) continue;
    await enviarConfirmacion(supabase, o.id, String(o.payment_method ?? "web"));
    n++;
  }
  return n;
}
