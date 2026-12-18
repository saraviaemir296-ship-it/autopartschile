// CONCILIADOR DE MERCADO PAGO (se ejecuta a mano, sin cron).
// Para qué: hay órdenes web de Mercado Pago que quedaron 'pending' sin saber si el cliente pagó
// (el aviso no llegó, o el cliente abandonó el pago). Esta función le pregunta a Mercado Pago por
// cada orden y aplica exactamente las mismas reglas que el aviso (_shared/mp_pago.ts).
//
// Uso (solo administrador o service_role):
//   POST /functions/v1/mp-reconcile            → SOLO INFORMA qué haría. No escribe nada.
//   POST /functions/v1/mp-reconcile?aplicar=1  → aplica los pagos encontrados y cancela las órdenes
//                                                 sin ningún pago en Mercado Pago tras 48 h.
// Reglas de seguridad:
//  - El estado del pago se lee de la API de Mercado Pago con nuestra clave, nunca de quien llama.
//  - Una orden se cancela solo si: status 'pending', sin mp_payment_id, más de 48 h, y la búsqueda
//    en Mercado Pago respondió bien y vino vacía. Si la API falla, la orden no se toca.
//  - Las órdenes 'completed' no se miran (el reembolso de una completada lo sigue manejando el aviso).
//  - Es idempotente: ejecutarla dos veces seguidas no cambia nada la segunda vez.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { mapMpStatusToOrderStatus, PagoMp, procesarPagoMp } from "../_shared/mp_pago.ts";
import { liberarPedido } from "../_shared/reserva.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const MP_ACCESS_TOKEN = Deno.env.get("MP_ACCESS_TOKEN") ?? "";
const DIAS_VENTANA = 30;
const HORAS_SIN_PAGO = 48;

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

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function autorizado(req: Request, serviceKey: string): Promise<boolean> {
  const auth = req.headers.get("Authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "");
  if (!token) return false;
  if (token === serviceKey) return true;
  if (!ANON) return false;
  const uc = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: u } = await uc.auth.getUser();
  if (!u?.user) return false;
  const { data: isAdm } = await uc.rpc("is_admin");
  return isAdm === true;
}

// Orden de preferencia cuando una orden tiene varios pagos (p. ej. uno rechazado y luego uno aprobado).
const PESO: Record<string, number> = { approved: 5, refunded: 4, charged_back: 4, in_process: 3, authorized: 3, pending: 2, rejected: 1, cancelled: 1 };
export function elegirPago(pagos: PagoMp[], orderId: string): PagoMp | null {
  const propios = pagos.filter((p) => String(p.external_reference ?? "") === orderId);
  if (!propios.length) return null;
  // La API ya los entrega del más nuevo al más viejo; sort es estable, así que a igual peso gana el más nuevo.
  return [...propios].sort((a, b) => (PESO[b.status] ?? 0) - (PESO[a.status] ?? 0))[0];
}

async function buscarPagos(orderId: string): Promise<PagoMp[] | null> {
  try {
    const r = await fetch(`https://api.mercadopago.com/v1/payments/search?external_reference=${encodeURIComponent(orderId)}&sort=date_created&criteria=desc`,
      { headers: { Authorization: `Bearer ${MP_ACCESS_TOKEN}` }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) { console.error("mp-reconcile: búsqueda falló", JSON.stringify({ orderId, status: r.status })); return null; }
    const body = await r.json();
    return Array.isArray(body?.results) ? body.results as PagoMp[] : null;
  } catch (e) { console.error("mp-reconcile: error de red", JSON.stringify({ orderId, e: String(e) })); return null; }
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "usar POST" }, 405);
  const serviceKey = getServiceRoleKey();
  if (!(await autorizado(req, serviceKey))) return json({ error: "no autorizado" }, 401);
  if (!MP_ACCESS_TOKEN) return json({ error: "MP_ACCESS_TOKEN no configurado" }, 500);

  const aplicar = new URL(req.url).searchParams.get("aplicar") === "1";
  const supabase = createClient(SUPABASE_URL, serviceKey, { auth: { persistSession: false } });
  const ahora = Date.now();
  const desde = new Date(ahora - DIAS_VENTANA * 86400000).toISOString();

  const { data: ordenes, error } = await supabase.from("orders")
    .select("id, status, total, mp_payment_id, created_at")
    .eq("payment_method", "mercadopago")
    .in("status", ["pending", "processing"])
    .gte("created_at", desde)
    .order("created_at", { ascending: true })
    .limit(50);
  if (error) { console.error("mp-reconcile: no se pudieron leer órdenes", JSON.stringify(error)); return json({ error: "no se pudieron leer las órdenes" }, 500); }

  const resumen = { modo: aplicar ? "aplicar" : "solo_informe", revisadas: 0, con_pago: 0, cancelar_sin_pago: 0, esperar: 0, error_api: 0 };
  const detalle: Array<Record<string, unknown>> = [];

  for (const o of (ordenes ?? []) as any[]) {
    resumen.revisadas++;
    const orderId = String(o.id);
    const pagos = await buscarPagos(orderId);
    if (pagos === null) { resumen.error_api++; detalle.push({ orden: o.id, accion: "sin_tocar", motivo: "Mercado Pago no respondió" }); continue; }

    const pago = elegirPago(pagos, orderId);
    if (pago) {
      resumen.con_pago++;
      const fila: Record<string, unknown> = { orden: o.id, pago: String(pago.id), estado_mp: pago.status, quedaria: mapMpStatusToOrderStatus(pago.status) };
      if (aplicar) fila.resultado = await procesarPagoMp(supabase, pago);
      detalle.push(fila);
      continue;
    }

    const horas = (ahora - new Date(o.created_at).getTime()) / 3600000;
    if (o.status === "pending" && !o.mp_payment_id && horas >= HORAS_SIN_PAGO) {
      resumen.cancelar_sin_pago++;
      const fila: Record<string, unknown> = { orden: o.id, accion: "cancelar", motivo: `sin pagos en Mercado Pago tras ${Math.floor(horas)} h` };
      if (aplicar) {
        const { data: c } = await supabase.from("orders")
          .update({ status: "cancelled", mp_payment_status: "sin_pago" })
          .eq("id", o.id).eq("status", "pending").is("mp_payment_id", null).select("id");
        fila.resultado = c && c.length ? "cancelada" : "cambió mientras tanto";
        if (c && c.length) await liberarPedido(supabase, o.id, "expirada", "Mercado Pago: sin pago en 48 h (conciliador)");
      }
      detalle.push(fila);
      continue;
    }
    resumen.esperar++;
    detalle.push({ orden: o.id, accion: "esperar", motivo: o.status === "processing" ? "en revisión, sin pago visible" : "menos de 48 h" });
  }

  console.log("mp-reconcile:", JSON.stringify(resumen));
  return json({ resumen, detalle });
});
