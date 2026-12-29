// Cupones de descuento (migración 20261229_cupones_descuento.sql). El descuento se calcula aquí, en el
// servidor, sobre el valor de los productos. El despacho no se descuenta y el despacho gratis se evalúa
// con el monto ya descontado. Un cupón no se suma a una oferta aceptada.
export const CUPON_RE = /^[A-Z0-9-]{4,32}$/;

export type CuponResultado =
  | { ok: true; codigo: string | null; porcentaje: number; descuento: number }
  | { ok: false; error: string };

export function normalizarCupon(raw: unknown): string {
  return String(raw ?? "").trim().toUpperCase();
}

export function calcularDescuento(subtotal: number, porcentaje: number): number {
  if (!(subtotal > 0) || !(porcentaje > 0)) return 0;
  return Math.min(Math.round(subtotal * porcentaje / 100), Math.round(subtotal));
}

export async function aplicarCupon(supabase: any, raw: unknown, subtotal: number, hayOferta: boolean, email: unknown): Promise<CuponResultado> {
  const codigo = normalizarCupon(raw);
  if (!codigo) return { ok: true, codigo: null, porcentaje: 0, descuento: 0 };
  if (!CUPON_RE.test(codigo)) return { ok: false, error: "El cupón no es válido." };
  if (hayOferta) return { ok: false, error: "El cupón no se puede usar junto con una oferta aceptada." };
  const { data: c, error } = await supabase.from("cupones")
    .select("codigo, porcentaje, usos_max, vence_at, activo, email").eq("codigo", codigo).maybeSingle();
  if (error) throw error;
  if (!c || !c.activo || (c.vence_at && new Date(c.vence_at).getTime() <= Date.now())) {
    return { ok: false, error: "El cupón no es válido o ya venció." };
  }
  if (c.email && String(c.email).toLowerCase() !== String(email ?? "").trim().toLowerCase()) {
    return { ok: false, error: "El cupón no es válido para este correo." };
  }
  const { data: usos, error: uErr } = await supabase.rpc("cupon_usos", { p_codigo: codigo });
  if (uErr) throw uErr;
  if (Number(usos) >= Number(c.usos_max)) return { ok: false, error: "El cupón ya fue utilizado." };
  const porcentaje = Number(c.porcentaje);
  return { ok: true, codigo, porcentaje, descuento: calcularDescuento(subtotal, porcentaje) };
}
