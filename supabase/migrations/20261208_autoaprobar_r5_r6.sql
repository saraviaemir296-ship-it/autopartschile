-- 08-12-2026 (autorizado por Emir): reglas R5 y R6 para que la cola de aprobaciones no se llene
-- de tareas ya resueltas. Solo cambian estados de agente_tareas (nunca borran filas).
insert into agente_reglas (id, agente, accion, descripcion, activa, actualizada_at) values
 ('R5', 'catalogador', 'revisar_numero_parte', 'La tarea "falta N° de parte" se cierra sola cuando la pieza ya tiene N° de parte, o cuando se vendió, quedó sin stock o fue dada de baja.', true, now()),
 ('R6', 'disenador', 'crear_imagen_promocional', 'La tarea "falta imagen promocional" se cierra sola cuando la pieza ya tiene imagen promocional, o cuando se vendió, quedó sin stock o fue dada de baja.', true, now())
on conflict (id) do update set descripcion = excluded.descripcion, activa = true, actualizada_at = now();

create or replace function public.agente_autoaprobar()
 returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare
  emir constant uuid := '0f2893a4-734c-4470-b02f-45a98ff01222';
  r record; p products; n1 int := 0; n1x int := 0; n2 int := 0; n3 int := 0; n4 int := 0; n5 int := 0; n6 int := 0;
begin
  if auth.uid() is not null and not public.is_admin() then raise exception 'no autorizado'; end if;

  if public.agente_regla_activa('R2') then
    with d as (
      select id, row_number() over (partition by agente, accion, entidad_tipo, entidad_id order by created_at desc, id desc) rn
        from agente_tareas where requiere_aprobacion and estado_aprobacion = 'pendiente' and entidad_id is not null)
    update agente_tareas t set estado_aprobacion = 'expirada',
           salida = coalesce(t.salida, '{}') || jsonb_build_object('regla', 'R2', 'motivo', 'Reemplazada por una propuesta más nueva del mismo agente')
      from d where d.id = t.id and d.rn > 1;
    get diagnostics n2 = row_count;
  end if;

  if public.agente_regla_activa('R3') then
    update agente_tareas set estado_aprobacion = 'expirada',
           salida = coalesce(salida, '{}') || jsonb_build_object('regla', 'R3', 'motivo', 'Borrador sin enviar por más de 72 horas')
     where requiere_aprobacion and estado_aprobacion = 'pendiente'
       and agente in ('recepcionista', 'cerrador', 'seguimiento') and accion in ('proponer_mensaje', 'responder_cliente')
       and created_at < now() - interval '72 hours';
    get diagnostics n3 = row_count;
  end if;

  if public.agente_regla_activa('R4') then
    update agente_tareas set estado_aprobacion = 'expirada',
           salida = coalesce(salida, '{}') || jsonb_build_object('regla', 'R4', 'motivo', 'Acción de la semana vencida (7 días)')
     where requiere_aprobacion and estado_aprobacion = 'pendiente' and agente = 'estratega' and accion = 'accion_semana'
       and created_at < now() - interval '7 days';
    get diagnostics n4 = row_count;
  end if;

  if public.agente_regla_activa('R5') then
    update agente_tareas t set estado_aprobacion = 'expirada',
           salida = coalesce(t.salida, '{}') || jsonb_build_object('regla', 'R5', 'motivo',
             case when nullif(btrim(pr.oem_number), '') is not null then 'Resuelta: la pieza ya tiene N° de parte' else 'La pieza ya no está a la venta' end)
      from products pr
     where t.estado_aprobacion = 'pendiente' and t.agente = 'catalogador' and t.accion = 'revisar_numero_parte'
       and t.entidad_tipo = 'product' and pr.id = t.entidad_id::bigint
       and (nullif(btrim(pr.oem_number), '') is not null or pr.deleted_at is not null or not pr.is_active
            or coalesce(pr.stock, 0) <= 0 or pr.part_status in ('vendida', 'no_disponible'));
    get diagnostics n5 = row_count;
  end if;

  if public.agente_regla_activa('R6') then
    update agente_tareas t set estado_aprobacion = 'expirada',
           salida = coalesce(t.salida, '{}') || jsonb_build_object('regla', 'R6', 'motivo',
             case when nullif(btrim(pr.imagen_promocional_url), '') is not null then 'Resuelta: la pieza ya tiene imagen promocional' else 'La pieza ya no está a la venta' end)
      from products pr
     where t.estado_aprobacion = 'pendiente' and t.agente = 'disenador' and t.accion = 'crear_imagen_promocional'
       and t.entidad_tipo = 'product' and pr.id = t.entidad_id::bigint
       and (nullif(btrim(pr.imagen_promocional_url), '') is not null or pr.deleted_at is not null or not pr.is_active
            or coalesce(pr.stock, 0) <= 0 or pr.part_status in ('vendida', 'no_disponible'));
    get diagnostics n6 = row_count;
  end if;

  if public.agente_regla_activa('R1') then
    for r in select id, entidad_id from agente_tareas
              where requiere_aprobacion and estado_aprobacion = 'pendiente' and agente = 'publicador'
                and accion = 'proponer_publicacion' and entidad_tipo = 'product' order by id limit 200 loop
      select * into p from products where id = r.entidad_id::bigint;
      if p.id is not null and p.deleted_at is null and coalesce(p.stock, 0) > 0 and p.part_status not in ('vendida','no_disponible')
         and (nullif(btrim(p.oem_number), '') is not null or coalesce(p.metadata->>'publicar_sin_oem', '') = 'true')
         and jsonb_typeof(p.images) = 'array' and jsonb_array_length(p.images) > 0
         and nullif(btrim(p.imagen_promocional_url), '') is not null
         and p.precio_estado = 'fijado' and coalesce(p.price_sale, 0) > 0 then
        begin
          update agente_tareas set estado_aprobacion = 'aprobada', aprobado_por = emir, decidido_at = now(),
                 salida = coalesce(salida, '{}') || jsonb_build_object('regla', 'R1', 'aprobada_por_regla', true)
           where id = r.id;
          n1 := n1 + 1;
        exception when others then
          update agente_tareas set salida = coalesce(salida, '{}') || jsonb_build_object('regla_error', left(sqlerrm, 200)) where id = r.id;
        end;
      else
        update agente_tareas set estado_aprobacion = 'expirada',
               salida = coalesce(salida, '{}') || jsonb_build_object('regla', 'R1', 'motivo', 'La pieza ya no cumple (vendida, sin stock, sin foto, sin N° de parte o sin precio fijado)')
         where id = r.id;
        n1x := n1x + 1;
      end if;
    end loop;
  end if;

  return jsonb_build_object('R1_aprobadas', n1, 'R1_vencidas', n1x, 'R2_duplicadas', n2, 'R3_borradores_vencidos', n3, 'R4_vencidas', n4,
                            'R5_numero_parte_resueltas', n5, 'R6_promo_resueltas', n6);
end $function$;
