// GENERADO por scripts/gen_tarifas.py desde docs/equipo-ia/tarifas_despacho.json. No editar a mano.
// Despacho propio en la Región Metropolitana, tarifa por comuna (aprobada por Emir 2026-12-08).
// Fuera de la RM: por pagar (Starken, Chilexpress, Blue Express, TVP o Varmontt, elige el cliente), shipping 0.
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

// Despacho económico (sin apuro): entrega en 2 a 4 días hábiles en nuestra ruta o el sábado.
export const TARIFAS_RM_ECO: Record<string, number> = {
 "La Pintana": 5000,
 "El Bosque": 5000,
 "San Bernardo": 6000,
 "San Ramón": 6000,
 "La Granja": 8000,
 "La Cisterna": 8000,
 "Puente Alto": 8000,
 "La Florida": 9000,
 "San Miguel": 9000,
 "San Joaquín": 11000,
 "Pirque": 11000,
 "Lo Espejo": 11000,
 "Macul": 11000,
 "Calera de Tango": 12000,
 "Padre Hurtado": 13000,
 "Pedro Aguirre Cerda": 14000,
 "Peñalolén": 14000,
 "Cerrillos": 14000,
 "Ñuñoa": 14000,
 "Maipú": 15000,
 "La Reina": 16000,
 "Providencia": 17000,
 "Las Condes": 17000,
 "Estación Central": 17000,
 "Santiago": 18000,
 "Quinta Normal": 18000,
 "Vitacura": 18000,
 "Independencia": 18000,
 "Peñaflor": 18000,
 "Lo Prado": 19000,
 "Recoleta": 20000,
 "Pudahuel": 20000,
 "Buin": 20000,
 "Cerro Navia": 20000,
 "Conchalí": 21000,
 "Renca": 21000,
 "Huechuraba": 22000,
 "San José de Maipo": 23000,
 "Lo Barnechea": 23000,
 "Talagante": 24000,
 "Paine": 24000,
 "Quilicura": 25000,
 "El Monte": 28000,
 "Isla de Maipo": 32000,
 "Lampa": 33000,
 "Colina": 34000,
 "Curacaví": 39000,
 "Melipilla": 40000,
 "María Pinto": 44000,
 "Tiltil": 51000,
 "San Pedro": 63000,
 "Alhué": 78000
};

const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const POR_NORM = new Map(Object.entries(TARIFAS_RM).map(([c, v]) => [norm(c), { comuna: c, tarifa: v }]));

export function esRM(region: unknown) { return /metropolitana/.test(norm(region)); }

/** Devuelve el cobro de despacho calculado en el servidor (nunca se confía en el navegador). */
export const CARRIERS_POR_PAGAR = ["starken", "chilexpress", "bluexpress", "tvp", "varmontt"] as const;
// La tabla orders solo acepta starken|dhl|chilexpress|bluexpress|otro: TVP y Varmontt se guardan como "otro" + carrier_nombre.
const CARRIER_BD: Record<string, string> = { tvp: "otro", varmontt: "otro" };
const CARRIER_NOMBRE: Record<string, string> = { starken: "Starken", chilexpress: "Chilexpress", bluexpress: "Blue Express", tvp: "TVP", varmontt: "Varmontt" };
type Carrier = typeof CARRIERS_POR_PAGAR[number];

// Política publicada (aprobada por Emir 2026-12-08): en la RM, compras desde este monto tienen despacho
// ECONÓMICO gratis (2 a 4 días hábiles o sábado). Al otro día hábil se paga la tarifa de la comuna.
export const GRATIS_ECO_DESDE = 40000;

export function cotizarDespacho(region: unknown, comuna: unknown, carrierPedido?: unknown, modalidadPedida?: unknown, subtotal = 0):
  { ok: true; modalidad: "express" | "economico" | "por_pagar"; shipping: number; shipping_status: "quoted" | "pending_quote"; carrier: string | null; carrier_nombre: string | null; comuna: string } | { ok: false; error: string } {
  if (esRM(region)) {
    const hit = POR_NORM.get(norm(comuna));
    if (!hit) return { ok: false, error: "Comuna de la Región Metropolitana no reconocida" };
    const gratis = Number(subtotal) >= GRATIS_ECO_DESDE;
    const eco = modalidadPedida === "economico" && (gratis || TARIFAS_RM_ECO[hit.comuna] < hit.tarifa);
    return { ok: true, modalidad: eco ? "economico" : "express", shipping: eco ? (gratis ? 0 : TARIFAS_RM_ECO[hit.comuna]) : hit.tarifa, shipping_status: "quoted", carrier: null, carrier_nombre: null, comuna: hit.comuna };
  }
  const carrier: Carrier = (CARRIERS_POR_PAGAR as readonly string[]).includes(String(carrierPedido)) ? (carrierPedido as Carrier) : "starken";
  return { ok: true, modalidad: "por_pagar", shipping: 0, shipping_status: "pending_quote", carrier: CARRIER_BD[carrier] ?? carrier, carrier_nombre: CARRIER_NOMBRE[carrier], comuna: String(comuna ?? "").slice(0, 80) };
}
