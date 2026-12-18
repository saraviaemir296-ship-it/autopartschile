// AVISO DE PAGO DE MERCADO PAGO (webhook).
// Se despliega junto con mp-create-preference y una compra de prueba (ver docs/equipo-ia/al_publicar.md).
// Las reglas de negocio viven en _shared/mp_pago.ts (compartidas con el conciliador mp-reconcile):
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
import { procesarPagoMp } from "../_shared/mp_pago.ts";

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
    if (!payment.external_reference) return new Response("ok", { status: 200 });
    const supabase = createClient(SUPABASE_URL, getServiceRoleKey(), { auth: { persistSession: false } });
    // Mismas reglas que el conciliador (mp-reconcile): ver _shared/mp_pago.ts.
    const r = await procesarPagoMp(supabase, payment);
    console.log("mp-webhook:", JSON.stringify({ orderId: payment.external_reference, pago: String(payment.id), estado: payment.status, resultado: r }));
    return new Response("ok", { status: 200 });
  } catch (err) {
    console.error("fatal", err instanceof Error ? err.message : String(err));
    return new Response("ok", { status: 200 });
  }
});
