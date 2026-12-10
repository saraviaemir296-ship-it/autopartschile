import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";

/**
 * Confirmación escrita de la compra (art. 12 A Ley 19.496): se envía por correo al cliente
 * cuando el pago queda confirmado, con las condiciones que aceptó.
 * PREPARADO, NO ACTIVO: solo envía si existen los secretos BREVO_API_KEY y CONFIRM_FROM_EMAIL.
 * Sin ellos no hace nada. Nunca bloquea ni revierte el pago: cualquier error queda en notes.
 */
export const CONDICIONES_VERSION = "2026-12-09-provisional";

const CONDICIONES_HTML = `
<ul>
<li>Repuesto original <b>usado</b>, en el estado informado en la ficha, las fotos, el video y el chat.</li>
<li><b>Derecho a retracto:</b> 10 días desde la recepción, devolviendo la pieza sin instalar ni usar más allá de su inspección y con su embalaje en buen estado. Las exclusiones legales que apliquen a una pieza se informan antes del pago.</li>
<li>Piezas mecánicas, de carrocería e interior: 7 días de garantía de funcionamiento. Piezas eléctricas y electrónicas: se prueban antes de la entrega y se envía el video de la prueba.</li>
<li>El retracto es independiente de las garantías legales o voluntarias.</li>
<li>Condiciones completas: <a href="https://desarmaduriasaravia.cl/garantias">desarmaduriasaravia.cl/garantias</a></li>
</ul>`;

function esc(s: unknown) {
  return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
}

export async function enviarConfirmacion(supabase: SupabaseClient, orderId: number): Promise<"enviado" | "omitido" | "error"> {
  const key = Deno.env.get("BREVO_API_KEY");
  const from = Deno.env.get("CONFIRM_FROM_EMAIL");
  if (!key || !from) return "omitido";
  try {
    const { data: order } = await supabase.from("orders").select("id, total, shipping, notes, customer_id, created_at").eq("id", orderId).single();
    if (!order) return "error";
    const { data: cust } = await supabase.from("customers").select("email").eq("id", order.customer_id).single();
    const { data: items } = await supabase.from("order_items").select("sku, name, quantity").eq("order_id", orderId);
    if (!cust?.email) return "error";
    const filas = (items ?? []).map((i) => `<li>${esc(i.quantity)}× ${esc(i.name)} (${esc(i.sku)})</li>`).join("");
    const html = `<p>Gracias por su compra en Desarmaduría Saravia.</p>
<p><b>Pedido #${esc(order.id)}</b> · Total $${Number(order.total).toLocaleString("es-CL")}</p><ul>${filas}</ul>
<p><b>Condiciones de su compra</b> (versión ${CONDICIONES_VERSION}):</p>${CONDICIONES_HTML}
<p>Desarmaduría Saravia · Av. Lo Blanco 1072, La Pintana · WhatsApp +56 9 5381 7335</p>`;
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { name: "Desarmaduría Saravia", email: from },
        to: [{ email: cust.email }],
        subject: `Confirmación de su compra #${order.id} — Desarmaduría Saravia`,
        htmlContent: html,
      }),
    });
    const out = await res.json().catch(() => ({}));
    let notes: Record<string, unknown> = {};
    try { notes = JSON.parse(order.notes ?? "{}"); } catch { notes = { notas_previas: order.notes }; }
    notes.confirmacion_escrita = { estado: res.ok ? "enviado" : "error", message_id: out?.messageId ?? null, version: CONDICIONES_VERSION, at: new Date().toISOString() };
    await supabase.from("orders").update({ notes: JSON.stringify(notes) }).eq("id", orderId);
    return res.ok ? "enviado" : "error";
  } catch (_e) {
    return "error";
  }
}
