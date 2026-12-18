// SV-0220: tope a la creación de pedidos web. Usa limite_pedido() de la migración
// supabase/migrations/20261216b_limite_pedidos_web.sql.
//
// Falla ABIERTA: si la función SQL no existe todavía o la base responde con error, el pedido sigue
// (el tope es contra abuso; no debe cortar ventas reales). No se registra el correo en el log.

import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";

export const MSG_LIMITE =
  "Recibimos varios intentos de compra seguidos. Espere unos minutos e intente de nuevo, o escríbanos por WhatsApp y lo atendemos.";

export async function revisarLimitePedido(supabase: SupabaseClient, email: string): Promise<{ ok: boolean; motivo?: string }> {
  try {
    // Mismo correo, mismo contador en Webpay y Mercado Pago: se normaliza aquí y no en cada función.
    const { data, error } = await supabase.rpc("limite_pedido", { p_email: String(email ?? "").trim().toLowerCase() });
    if (error) {
      const ausente = error.code === "42883" || error.code === "PGRST202" || /could not find the function/i.test(error.message ?? "");
      if (ausente) console.warn("limite_pedido: función ausente (migración no aplicada); se sigue sin tope");
      else console.error("limite_pedido: error; se sigue sin tope", JSON.stringify({ code: error.code, message: error.message }));
      return { ok: true };
    }
    if (typeof data === "string" && data) {
      console.warn("limite_pedido: rechazado", JSON.stringify({ motivo: data }));
      return { ok: false, motivo: data };
    }
    return { ok: true };
  } catch (e) {
    console.error("limite_pedido: excepción; se sigue sin tope", String(e));
    return { ok: true };
  }
}
