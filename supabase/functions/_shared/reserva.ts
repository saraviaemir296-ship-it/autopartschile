// Reserva central de stock (P0, 10-dic-2026). Usa las funciones SQL de la migración
// supabase/migrations/20261210b_reserva_stock_provisional.sql (todo o nada, bloqueo de filas en orden).
//
// Compatibilidad de despliegue: si la migración todavía NO está aplicada (la función SQL no existe),
// estas funciones avisan en el log y devuelven `motorAusente: true` para que el flujo siga como antes
// (sin reserva, con el descuento ítem por ítem). Así el orden de despliegue no puede cortar ventas.
// Orden correcto: 1) aplicar migración, 2) desplegar funciones, 3) verificar que el log no diga "motor ausente".

import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";

export type ResultadoReserva = { ok: boolean; motorAusente?: boolean; noDisponibles?: string[]; motivo?: string; expiresAt?: string };

// Postgres 42883 = función inexistente; PostgREST PGRST202 = función no encontrada en el esquema.
function esFuncionAusente(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  return !!e && (e.code === "42883" || e.code === "PGRST202" || /could not find the function/i.test(e.message ?? ""));
}

export async function reservarPedido(supabase: SupabaseClient, orderId: number | string, canal: "webpay" | "mercadopago", minutos: number): Promise<ResultadoReserva> {
  const { data, error } = await supabase.rpc("reservar_stock_pedido", { p_order_id: Number(orderId), p_canal: canal, p_minutos: minutos });
  if (error) {
    if (esFuncionAusente(error)) {
      console.warn("reserva: motor ausente (migración no aplicada); se sigue sin reservar", JSON.stringify({ orderId }));
      return { ok: true, motorAusente: true };
    }
    // Error inesperado de la base: no se habilita el pago (más vale perder un intento que vender dos veces).
    console.error("reserva: error al reservar", JSON.stringify({ orderId, error }));
    return { ok: false, motivo: "error_reserva" };
  }
  const r = (data ?? {}) as { ok?: boolean; motivo?: string; no_disponibles?: string[]; expires_at?: string };
  return { ok: r.ok === true, motivo: r.motivo, noDisponibles: r.no_disponibles, expiresAt: r.expires_at };
}

export async function liberarPedido(supabase: SupabaseClient, orderId: number | string, estado: "liberada" | "expirada" | "cancelada", motivo: string): Promise<void> {
  const { error } = await supabase.rpc("liberar_reserva_pedido", { p_order_id: Number(orderId), p_estado: estado, p_motivo: motivo });
  if (error && !esFuncionAusente(error)) console.error("reserva: error al liberar", JSON.stringify({ orderId, error }));
}

// Descuento de stock al confirmar un pago: todas las piezas o ninguna.
// Devuelve null si el motor no existe (el llamador usa su descuento anterior).
export async function descontarPedido(supabase: SupabaseClient, orderId: number | string): Promise<{ ok: boolean; faltan: string[] } | null> {
  const { data, error } = await supabase.rpc("descontar_stock_pedido", { p_order_id: Number(orderId) });
  if (error) {
    if (esFuncionAusente(error)) return null;
    console.error("reserva: error al descontar", JSON.stringify({ orderId, error }));
    // Sin respuesta clara no se descuenta nada y se marca para revisión (el llamador alerta).
    return { ok: false, faltan: ["(error de base al descontar: revisar el pedido)"] };
  }
  const r = (data ?? {}) as { ok?: boolean; no_disponibles?: string[] };
  return { ok: r.ok === true, faltan: r.ok === true ? [] : (r.no_disponibles ?? ["(sin detalle)"]) };
}

// Pago incierto: la reserva sigue bloqueando hasta conocer el estado real del pago.
export async function reservaEnRevision(supabase: SupabaseClient, orderId: number | string, motivo: string): Promise<void> {
  const { data, error } = await supabase.rpc("reserva_en_revision", { p_order_id: Number(orderId), p_motivo: motivo });
  if (error && !esFuncionAusente(error)) console.error("reserva: error al pasar a revisión", JSON.stringify({ orderId, error }));
  if (!error && data === false) console.warn("reserva: no se pudo mantener (pieza tomada por otro o sin reserva)", JSON.stringify({ orderId }));
}
