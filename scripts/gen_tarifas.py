"""Genera las tarifas de despacho (RM) para el backend y la web desde docs/equipo-ia/tarifas_despacho.json.
Una sola fuente: si cambia una tarifa, editar el JSON y correr: python3 scripts/gen_tarifas.py"""
import json, pathlib
R = pathlib.Path(__file__).resolve().parent.parent
rows = json.loads((R / 'docs/equipo-ia/tarifas_despacho.json').read_text())
t = {r['comuna']: int(r['tarifa']) for r in rows}
# Económico: sin viaje dedicado (va en la ruta de la semana o el sábado). 60% de la tarifa, redondeado
# hacia arriba a $1.000, mínimo $5.000. Para cambiar el descuento, cambiar ECO_FACTOR y correr este script.
ECO_FACTOR = 0.60
import math
eco = {c: max(5000, math.ceil(v * ECO_FACTOR / 1000) * 1000) for c, v in t.items()}
body_eco = json.dumps(eco, ensure_ascii=False, indent=1)
body = json.dumps(t, ensure_ascii=False, indent=1)
(R / 'supabase/functions/_shared/despacho.ts').write_text(f'''// GENERADO por scripts/gen_tarifas.py desde docs/equipo-ia/tarifas_despacho.json. No editar a mano.
// Despacho propio en la Región Metropolitana, tarifa por comuna (aprobada por Emir 2026-12-08).
// Fuera de la RM: por pagar (Starken, Chilexpress, Blue Express, TVP o Varmontt, elige el cliente), shipping 0.
export const TARIFAS_RM: Record<string, number> = {body};

// Despacho económico (sin apuro): entrega en 2 a 4 días hábiles en nuestra ruta o el sábado.
export const TARIFAS_RM_ECO: Record<string, number> = {body_eco};

const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLowerCase().replace(/\\s+/g, " ").trim();
const POR_NORM = new Map(Object.entries(TARIFAS_RM).map(([c, v]) => [norm(c), {{ comuna: c, tarifa: v }}]));

export function esRM(region: unknown) {{ return /metropolitana/.test(norm(region)); }}

/** Devuelve el cobro de despacho calculado en el servidor (nunca se confía en el navegador). */
export const CARRIERS_POR_PAGAR = ["starken", "chilexpress", "bluexpress", "tvp", "varmontt"] as const;
// La tabla orders solo acepta starken|dhl|chilexpress|bluexpress|otro: TVP y Varmontt se guardan como "otro" + carrier_nombre.
const CARRIER_BD: Record<string, string> = {{ tvp: "otro", varmontt: "otro" }};
const CARRIER_NOMBRE: Record<string, string> = {{ starken: "Starken", chilexpress: "Chilexpress", bluexpress: "Blue Express", tvp: "TVP", varmontt: "Varmontt" }};
type Carrier = typeof CARRIERS_POR_PAGAR[number];

// Política publicada (aprobada por Emir 2026-12-08): en la RM, compras desde este monto tienen despacho
// ECONÓMICO gratis (2 a 4 días hábiles o sábado). Al otro día hábil se paga la tarifa de la comuna.
export const GRATIS_ECO_DESDE = 40000;

export function cotizarDespacho(region: unknown, comuna: unknown, carrierPedido?: unknown, modalidadPedida?: unknown, subtotal = 0):
  {{ ok: true; modalidad: "express" | "economico" | "por_pagar"; shipping: number; shipping_status: "quoted" | "pending_quote"; carrier: string | null; carrier_nombre: string | null; comuna: string }} | {{ ok: false; error: string }} {{
  if (esRM(region)) {{
    const hit = POR_NORM.get(norm(comuna));
    if (!hit) return {{ ok: false, error: "Comuna de la Región Metropolitana no reconocida" }};
    const gratis = Number(subtotal) >= GRATIS_ECO_DESDE;
    const eco = modalidadPedida === "economico" && (gratis || TARIFAS_RM_ECO[hit.comuna] < hit.tarifa);
    return {{ ok: true, modalidad: eco ? "economico" : "express", shipping: eco ? (gratis ? 0 : TARIFAS_RM_ECO[hit.comuna]) : hit.tarifa, shipping_status: "quoted", carrier: null, carrier_nombre: null, comuna: hit.comuna }};
  }}
  const carrier: Carrier = (CARRIERS_POR_PAGAR as readonly string[]).includes(String(carrierPedido)) ? (carrierPedido as Carrier) : "starken";
  return {{ ok: true, modalidad: "por_pagar", shipping: 0, shipping_status: "pending_quote", carrier: CARRIER_BD[carrier] ?? carrier, carrier_nombre: CARRIER_NOMBRE[carrier], comuna: String(comuna ?? "").slice(0, 80) }};
}}
''')
(R / 'js/tarifas-despacho.js').write_text(f'''/* GENERADO por scripts/gen_tarifas.py. Solo para mostrar el valor: el cobro real lo calcula el servidor. */
window.APC_TARIFAS_RM = {json.dumps(t, ensure_ascii=False)};
window.APC_TARIFAS_RM_ECO = {json.dumps(eco, ensure_ascii=False)};
window.APC_GRATIS_ECO_DESDE = 40000;
''')
print(len(t), 'comunas')
