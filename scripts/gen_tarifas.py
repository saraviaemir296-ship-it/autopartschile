"""Genera las tarifas de despacho (RM) para el backend y la web desde docs/equipo-ia/tarifas_despacho.json.
Una sola fuente: si cambia una tarifa, editar el JSON y correr: python3 scripts/gen_tarifas.py"""
import json, pathlib
R = pathlib.Path(__file__).resolve().parent.parent
rows = json.loads((R / 'docs/equipo-ia/tarifas_despacho.json').read_text())
t = {r['comuna']: int(r['tarifa']) for r in rows}
body = json.dumps(t, ensure_ascii=False, indent=1)
(R / 'supabase/functions/_shared/despacho.ts').write_text(f'''// GENERADO por scripts/gen_tarifas.py desde docs/equipo-ia/tarifas_despacho.json. No editar a mano.
// Despacho propio en la Región Metropolitana, tarifa por comuna (aprobada por Emir 2026-12-08).
// Fuera de la RM: por pagar (Starken, Chilexpress o Blue Express, elige el cliente), shipping 0.
export const TARIFAS_RM: Record<string, number> = {body};

const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLowerCase().replace(/\\s+/g, " ").trim();
const POR_NORM = new Map(Object.entries(TARIFAS_RM).map(([c, v]) => [norm(c), {{ comuna: c, tarifa: v }}]));

export function esRM(region: unknown) {{ return /metropolitana/.test(norm(region)); }}

/** Devuelve el cobro de despacho calculado en el servidor (nunca se confía en el navegador). */
export const CARRIERS_POR_PAGAR = ["starken", "chilexpress", "bluexpress"] as const;
type Carrier = typeof CARRIERS_POR_PAGAR[number];

export function cotizarDespacho(region: unknown, comuna: unknown, carrierPedido?: unknown):
  {{ ok: true; shipping: number; shipping_status: "quoted" | "pending_quote"; carrier: Carrier | null; comuna: string }} | {{ ok: false; error: string }} {{
  if (esRM(region)) {{
    const hit = POR_NORM.get(norm(comuna));
    if (!hit) return {{ ok: false, error: "Comuna de la Región Metropolitana no reconocida" }};
    return {{ ok: true, shipping: hit.tarifa, shipping_status: "quoted", carrier: null, comuna: hit.comuna }};
  }}
  const carrier: Carrier = (CARRIERS_POR_PAGAR as readonly string[]).includes(String(carrierPedido)) ? (carrierPedido as Carrier) : "starken";
  return {{ ok: true, shipping: 0, shipping_status: "pending_quote", carrier, comuna: String(comuna ?? "").slice(0, 80) }};
}}
''')
(R / 'js/tarifas-despacho.js').write_text(f'''/* GENERADO por scripts/gen_tarifas.py. Solo para mostrar el valor: el cobro real lo calcula el servidor. */
window.APC_TARIFAS_RM = {json.dumps(t, ensure_ascii=False)};
''')
print(len(t), 'comunas')
