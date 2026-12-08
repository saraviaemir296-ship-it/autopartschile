// GENERADO por scripts/gen_tarifas.py desde docs/equipo-ia/tarifas_despacho.json. No editar a mano.
// Despacho propio en la Región Metropolitana, tarifa por comuna (aprobada por Emir 2026-12-08).
// Fuera de la RM: por pagar (Starken, Chilexpress o Blue Express, elige el cliente), shipping 0.
export const TARIFAS_RM: Record<string, number> = {
 "La Pintana": 5000,
 "El Bosque": 8000,
 "San Bernardo": 9000,
 "San Ramón": 10000,
 "La Granja": 12000,
 "La Cisterna": 12000,
 "Puente Alto": 12000,
 "La Florida": 14000,
 "San Miguel": 15000,
 "San Joaquín": 17000,
 "Pirque": 18000,
 "Lo Espejo": 18000,
 "Macul": 18000,
 "Calera de Tango": 20000,
 "Padre Hurtado": 21000,
 "Pedro Aguirre Cerda": 22000,
 "Peñalolén": 23000,
 "Cerrillos": 23000,
 "Ñuñoa": 23000,
 "Maipú": 25000,
 "La Reina": 26000,
 "Providencia": 27000,
 "Las Condes": 28000,
 "Estación Central": 28000,
 "Santiago": 29000,
 "Quinta Normal": 30000,
 "Vitacura": 30000,
 "Independencia": 30000,
 "Peñaflor": 30000,
 "Lo Prado": 31000,
 "Recoleta": 32000,
 "Pudahuel": 32000,
 "Buin": 32000,
 "Cerro Navia": 33000,
 "Conchalí": 35000,
 "Renca": 35000,
 "Huechuraba": 36000,
 "San José de Maipo": 37000,
 "Lo Barnechea": 37000,
 "Talagante": 39000,
 "Paine": 39000,
 "Quilicura": 41000,
 "El Monte": 46000,
 "Isla de Maipo": 53000,
 "Lampa": 54000,
 "Colina": 56000,
 "Curacaví": 65000,
 "Melipilla": 66000,
 "María Pinto": 73000,
 "Tiltil": 84000,
 "San Pedro": 104000,
 "Alhué": 129000
};

const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const POR_NORM = new Map(Object.entries(TARIFAS_RM).map(([c, v]) => [norm(c), { comuna: c, tarifa: v }]));

export function esRM(region: unknown) { return /metropolitana/.test(norm(region)); }

/** Devuelve el cobro de despacho calculado en el servidor (nunca se confía en el navegador). */
export const CARRIERS_POR_PAGAR = ["starken", "chilexpress", "bluexpress"] as const;
type Carrier = typeof CARRIERS_POR_PAGAR[number];

export function cotizarDespacho(region: unknown, comuna: unknown, carrierPedido?: unknown):
  { ok: true; shipping: number; shipping_status: "quoted" | "pending_quote"; carrier: Carrier | null; comuna: string } | { ok: false; error: string } {
  if (esRM(region)) {
    const hit = POR_NORM.get(norm(comuna));
    if (!hit) return { ok: false, error: "Comuna de la Región Metropolitana no reconocida" };
    return { ok: true, shipping: hit.tarifa, shipping_status: "quoted", carrier: null, comuna: hit.comuna };
  }
  const carrier: Carrier = (CARRIERS_POR_PAGAR as readonly string[]).includes(String(carrierPedido)) ? (carrierPedido as Carrier) : "starken";
  return { ok: true, shipping: 0, shipping_status: "pending_quote", carrier, comuna: String(comuna ?? "").slice(0, 80) };
}
