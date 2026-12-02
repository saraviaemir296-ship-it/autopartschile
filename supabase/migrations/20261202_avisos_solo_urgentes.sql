-- Antes: un aviso por cada propuesta (~87 al día). Ahora: aviso inmediato solo para lo urgente
-- (cliente esperando, pieza vendida activa en ML, pago por recuperar). El resto llega resumido en el semáforo.
create or replace function public.agente_tareas_notificar()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  if new.requiere_aprobacion and new.estado_aprobacion = 'pendiente'
     and (tg_op = 'INSERT' or old.estado_aprobacion is distinct from 'pendiente')
     and new.accion in ('responder_cliente','whatsapp_responder','sin_stock','elegir_repuesto','revisar_adjunto',
                        'ml_pausar_vendidas','recuperar_pago') then
    perform public.notificar(
      '🤖 ' || initcap(replace(new.agente, '_', ' ')) || ' propone: ' || replace(new.accion, '_', ' '),
      left(coalesce(new.propuesta, ''), 300), '/admin/equipo-ia.html#aprob', 'aprobacion:' || new.id,
      jsonb_build_object('tarea_id', new.id, 'agente', new.agente, 'accion', new.accion));
  end if;
  return new;
end $function$;
