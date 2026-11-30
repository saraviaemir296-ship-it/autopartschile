-- 29/30-nov-2026 · Aplicado directo en la base (execute_sql); este archivo documenta.

-- 1) public.cerrador_mensaje(uuid,int) reescrita (texto completo: pg_get_functiondef en la base).
--    Problema: 46 mensajes pendientes decían "Sigue disponible a $0" (fmt_clp(null) = '$0'), "Hola ," sin nombre,
--    prometían "garantía" a piezas eléctricas y afirmaban stock/reserva sin pieza vinculada.
--    Reglas nuevas: archivado / grúa / precio cotizado < $1.000 / pieza vinculada no disponible → no se propone mensaje;
--    saludo con nombre solo si parece persona; trato de usted y una sola pregunta; "garantía" solo mecánica/carrocería
--    (eléctricas: "se prueba antes de la entrega y le mandamos video"); "¿Se lo reservo?" y link a la ficha solo con pieza
--    vinculada y disponible; sin pieza vinculada: "Se lo cotizamos en $X. Si todavía lo necesita, le confirmo que siga disponible."
-- 2) Edge function seguimiento-leads v5: mismas reglas en plantillas y prompt; salta chats archivados y grúas.
-- 3) conocimiento_agentes: whatsapp_auditoria ("Nunca enviar" → solo en revisión/clasificación) y reglas_de_oro #1
--    (agrega los mensajes que Emir autoriza por escrito en su orden de responder WhatsApp).
-- 4) crm_conversations +56984186540: wa_archivado_at (Emir ordenó no responder).

-- 5) Vista de chats con plata en juego para revisar EN VIVO (no es estado actual: datos de la última lectura).
create or replace view public.v_wa_revisar_en_vivo with (security_invoker = true) as
select c.id as conversation_id, coalesce(a.nombre, c.contact_name) as nombre, coalesce(a.telefono_e164, c.contact_phone) as telefono,
       coalesce(a.repuesto, c.pieza_buscada) as pieza, coalesce(a.vehiculo, c.vehiculo_buscado) as vehiculo,
       nullif(coalesce(a.precio_cotizado, c.precio_cotizado), 0) as precio_cotizado, coalesce(a.categoria, c.categoria_wa) as categoria,
       a.potencial, a.esperando as esperaba_respuesta_el_26_11, a.ultima_interaccion, a.ultimo_mensaje_cliente, a.proxima_accion, a.revisado_at
  from wa_auditoria_chats a join crm_conversations c on c.id = a.conversation_id
 where c.deleted_at is null and c.closed_at is null and c.wa_archivado_at is null and coalesce(a.archivado, false) = false
   and coalesce(c.negocio, a.negocio, '') not in ('gruas', 'otro') and coalesce(a.potencial, 'medio') in ('alto', 'medio')
   and coalesce(a.categoria, c.categoria_wa) in ('lead_caliente','lead_pendiente','pago_pendiente','producto_reservado','cotizacion_enviada','cliente_recurrente')
   and a.revisado_at < (date_trunc('day', now() at time zone 'America/Santiago') at time zone 'America/Santiago')
 order by case a.potencial when 'alto' then 0 else 1 end, a.esperando desc, nullif(coalesce(a.precio_cotizado, c.precio_cotizado), 0) desc nulls last, a.ultima_interaccion desc nulls last;
revoke all on public.v_wa_revisar_en_vivo from anon, public;
grant select on public.v_wa_revisar_en_vivo to authenticated;
-- 30-11: 106 chats, 38 de potencial alto, $10,8 M cotizados.
-- Tareas: 102 pendientes de responder/seguimiento/cierre armadas con chats del 26-11 → rechazadas como obsoletas
--   (54 recepcionista, 37 cerrador, 11 seguimiento). Las de hoy (revisión en vivo del agente) no se tocaron.

-- 6) mercadolibre_revisar: las pausadas con metadata.meli_pausa_intencional no se proponen para reactivar.
--    SWK12M18-100 (motor K12M) marcado: en la web dice "requiere empaquetadura de culata" y en ML no.
-- 7) SX41010R-091 (capot SX4 rojo) → vendida: vendido 16-nov con la máscara según notas del vehículo.
-- 8) CIAZ18-PLATA: costo_compra 1.000.000 y fecha 21-11 (de sus notas). Despiece listo para generar (155 piezas en simulación)
--    cuando Emir confirme dirección y frenos traseros.

-- 9) Edge function meli-publish v16: si ningún archivo se llama "*foto*", a ML van las fotos SIN la promo (*promo*).
--    Antes mandaba todas con la promo primero (las 24 piezas cargadas el 30-11 tienen la promo como images[0]) → revisión en ML.
-- 10) SX40515-186 (chapa de capot SX4): quedaba 1 de 2 (venta de caja del 06-11 vendió una); aviso MLC2405453257 reactivado.
