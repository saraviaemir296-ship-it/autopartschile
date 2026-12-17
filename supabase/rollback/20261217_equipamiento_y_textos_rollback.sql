-- Reversión de 20261217_equipamiento_y_textos.sql: vuelve a las funciones y textos del 17-12 antes del cambio.
begin;
drop function if exists public.vehiculo_equipamiento(bigint, text, boolean);

create or replace function public._warranty_default()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.warranty is null or new.warranty ~* '^sin garant[ií]a \(repuesto usado\)' then
    new.warranty := case when public._es_electrico(new.name) then 'Sin garantía posventa (pieza eléctrica/electrónica). Venía funcionando en el vehículo y se prueba antes de la entrega.' else 'Garantía de funcionamiento 7 días' end;
  end if;
  return new;
end $$;

update public.products set warranty = 'Sin garantía posventa (pieza eléctrica/electrónica). Venía funcionando en el vehículo y se prueba antes de la entrega.'
 where warranty = 'Pieza eléctrica/electrónica: venía funcionando en el vehículo, se prueba antes de la entrega y le enviamos video.';
update public.products set warranty = 'Sin garantía posventa (pieza eléctrica/electrónica). Se prueba antes de la entrega y se envía video.'
 where warranty = 'Pieza eléctrica/electrónica: se prueba antes de la entrega y le enviamos video.';
-- (las dos frases que se unificaron en 'Pieza eléctrica: se prueba antes de la entrega y le enviamos video.' vuelven a la más común)
update public.products set warranty = 'Sin garantía posventa (eléctrico). Se prueba antes de la entrega.'
 where warranty = 'Pieza eléctrica: se prueba antes de la entrega y le enviamos video.';

create or replace function public.redes_post_desarme(p_vehiculo bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v vehiculos; piezas text; n int; txt text; tid bigint;
begin
  select * into v from vehiculos where id = p_vehiculo;
  if v.id is null then return '{}'::jsonb; end if;
  if public.tarea_pendiente_existe('redes_sociales', 'proponer_post_desarme', 'vehiculo', p_vehiculo::text) then return '{"omitido":"ya propuesto"}'::jsonb; end if;
  select string_agg(name, ', ' order by price_sale desc), count(*) into piezas, n
    from (select name, price_sale from products where vehiculo_id = p_vehiculo and deleted_at is null and coalesce(stock,0) > 0 order by price_sale desc nulls last limit 8) x;
  txt := '🚗 LLEGÓ A DESARME: ' || concat_ws(' ', v.marca, v.modelo, v.motor, case when v.anio_desde is not null then v.anio_desde || coalesce('-' || nullif(v.anio_hasta, v.anio_desde), '') end) || coalesce(' ' || v.color, '') || E'\n\n'
      || case when n > 0 then 'Ya tenemos disponibles: ' || piezas || case when n >= 8 then ' y más.' else '.' end || E'\n\n' else 'Estamos sacando las piezas. Pregunta por la tuya.' || E'\n\n' end
      || 'Repuestos originales, revisados, con garantía de funcionamiento de 7 días (excepto piezas eléctricas, que se prueban con video).' || E'\n'
      || 'Retiro en La Pintana o envío a todo Chile.' || E'\n\n'
      || '📲 WhatsApp +56 9 5381 7335 · autopartschile.cl' || E'\n'
      || '#desarmaduria #repuestos #' || lower(regexp_replace(coalesce(v.marca,''), '\s', '', 'g')) || ' #' || lower(regexp_replace(coalesce(v.modelo,''), '[\s-]', '', 'g')) || ' #repuestosusados #lapintana #santiago';
  insert into agente_tareas (agente, accion, entidad_tipo, entidad_id, requiere_aprobacion, estado_aprobacion, propuesta, salida)
  values ('redes_sociales', 'proponer_post_desarme', 'vehiculo', p_vehiculo::text, true, 'pendiente',
          'Post para Instagram y Facebook (publícalo desde el celular con 1 reel o 3 fotos del auto; aprobar = lo vas a publicar):' || E'\n\n' || txt,
          jsonb_build_object('texto', txt, 'vehiculo', v.codigo, 'piezas', n, 'fotos', v.images))
  returning id into tid;
  return jsonb_build_object('tarea', tid);
end $$;
commit;
