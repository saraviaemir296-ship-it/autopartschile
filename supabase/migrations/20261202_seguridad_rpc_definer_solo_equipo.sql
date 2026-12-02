-- 02-12-2026 · Aplicada con apply_migration (seguridad_rpc_definer_solo_equipo).
-- El asesor de Supabase marcó 69 funciones SECURITY DEFINER ejecutables por `anon` vía /rest/v1/rpc
-- (entre ellas finanzas_resumen y agente_tareas_ejecutar). Ninguna la usa la parte pública del sitio.

-- 1) responder_redactar devolvía datos del cliente (nombre, auto, pieza) a cualquier usuario con sesión: ahora solo equipo.
do $$
declare d text;
begin
  select pg_get_functiondef(p.oid) into d from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'responder_redactar';
  if d is not null and d !~* 'is_staff\s*\(' then
    d := regexp_replace(d, '\nbegin\n', E'\nbegin\n  if not public.is_staff() then raise exception ''no autorizado''; end if;\n', '');
    execute d;
  end if;
end $$;

-- 2) Nadie sin sesión las ejecuta. Las del panel quedan para usuarios con sesión (todas verifican is_staff);
--    las internas (cron, triggers, llamadas entre funciones) solo service_role.
--    is_staff / is_empleado se mantienen: las usan las políticas RLS de tablas públicas.
do $$
declare r record;
  panel text[] := array['empleado_agregar','empleado_quitar','empleado_tarea_lista','empleado_ubicacion','empleados_lista',
    'grupos_aprobar_publicacion','grupos_cola_estado','grupos_cola_resultado','grupos_cola_siguiente','grupos_guardar_link','grupos_registrar','grupos_sugeridos',
    'recortador_cola','recortador_guardar','responder_buscar_stock','responder_enviar','responder_marcar_respondido','responder_pendientes','responder_redactar',
    'wa_auditoria_abrir','wa_auditoria_cerrar','wa_auditoria_registrar','wa_config_guardar','wa_config_publica'];
  internas text[] := array['agente_nonce_consumir','agente_tareas_ejecutar','agente_tareas_ejecutar_precio','agente_tareas_notificar','caja_lote_proponer','caja_pedido_web_proponer',
    'caja_venta_candidatos','caja_venta_proponer','cerrador_mensaje','cerrador_revisar','cerrador_revisar_h','conjunto_no_disponible','cotizador_proponer','despacho_preparar',
    'empleado_guard_products','empleado_guard_publicaciones','estratega_dossier','finanzas_resumen','finanzas_revisar','grupos_compatibles_todos','importaciones_revisar',
    'ingreso_vehiculo_revisar','lead_match_stock','mercadolibre_revisar','precio_antiguedad_revisar','products_marcar_despublicar','publicaciones_validar','publicador_preparar',
    'recuperador_pagos_revisar','redes_post_desarme','responder_contexto','trg_caja_pedido_web','trg_conv_product','trg_despacho','trg_lead_entrante',
    'trg_msg_saliente_cierra_tarjeta','trg_oportunidad_comprada','trg_precio_fijado_cotizar','trg_product_publicable','trg_redes_vehiculo','trg_vehiculo_ingresado',
    'wa_auditoria_resumen','wa_chat_a_responder'];
begin
  for r in select p.oid::regprocedure sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prosecdef and p.proname = any(panel || internas) loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to service_role', r.sig);
    if r.proname = any(panel) then
      execute format('grant execute on function %s to authenticated', r.sig);
    else
      execute format('revoke execute on function %s from authenticated', r.sig);
    end if;
  end loop;
end $$;
-- Verificado el 02-12: anon → finanzas_resumen 401, agente_tareas_ejecutar 404; catálogo público 200 (1.008 piezas).
