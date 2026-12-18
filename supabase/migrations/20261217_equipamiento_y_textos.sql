-- EQUIPAMIENTO DESDE EL PANEL + TEXTOS AUTOMÁTICOS (17-12-2026) · SV-0329 / SV-0330.
-- Nivel B: se aplica solo con la aprobación explícita de Emir. Reversión: supabase/rollback/20261217_equipamiento_y_textos_rollback.sql
--
-- 1) vehiculo_equipamiento(): un empleado (staff) marca en el panel de despiece si el auto tiene cámara, sensores, airbags de cortina, etc.
--    Solo acepta las claves que usa el catálogo (lista cerrada) y valores sí/no/sin dato. Después vuelve a generar el despiece:
--    las piezas que ahora corresponden se crean como teóricas (ocultas, stock 0). Hoy solo un administrador puede editar vehiculos.
-- 2) Borrador de post de redes al entrar un auto: trata al cliente de usted y solo nombra piezas publicadas.
-- 3) Texto por defecto de piezas eléctricas: sin la palabra "garantía" (regla de Emir) y sin prometer pruebas ni video
--    (corrección legal del 10-12, ya en producción: "su estado y las pruebas realizadas se informan antes de la compra").
--    Se corrigen los textos ya guardados que tienen exactamente las frases automáticas; los escritos a mano no se tocan.
--    Ajuste 18-12 al aplicar: el texto anterior de esta migración prometía "se prueba antes de la entrega y le enviamos video",
--    que contradice la corrección legal; se reemplazó por el texto de arriba.

create or replace function public.vehiculo_equipamiento(p_vehiculo bigint, p_clave text, p_valor boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  claves constant text[] := array['adblue','airbags_cortina','airbags_laterales','aleron','alzavidrios_traseros_electricos','barras_techo',
    'camara_retroceso','cierre_centralizado','drl','espejos_electricos','foco_portalon','inyeccion_directa','mandos_volante','pantalla',
    'sensores_estacionamiento','tpms'];
  eq jsonb; r record;
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  if not (p_clave = any(claves)) then raise exception 'Equipamiento desconocido: %', p_clave; end if;
  select equipamiento into eq from public.vehiculos where id = p_vehiculo for update;
  if not found then raise exception 'El vehículo % no existe', p_vehiculo; end if;
  eq := coalesce(eq, '{}'::jsonb);
  eq := case when p_valor is null then eq - p_clave else eq || jsonb_build_object(p_clave, p_valor) end;
  update public.vehiculos set equipamiento = eq where id = p_vehiculo;
  select * into r from public.aplicar_despiece(p_vehiculo);
  return jsonb_build_object('equipamiento', eq, 'creadas', r.creadas, 'vinculadas', r.vinculadas);
end $$;
revoke execute on function public.vehiculo_equipamiento(bigint, text, boolean) from public, anon;
grant execute on function public.vehiculo_equipamiento(bigint, text, boolean) to authenticated, service_role;

create or replace function public.redes_post_desarme(p_vehiculo bigint)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v vehiculos; piezas text; n int; txt text; tid bigint;
begin
  select * into v from vehiculos where id = p_vehiculo;
  if v.id is null then return '{}'::jsonb; end if;
  if public.tarea_pendiente_existe('redes_sociales', 'proponer_post_desarme', 'vehiculo', p_vehiculo::text) then return '{"omitido":"ya propuesto"}'::jsonb; end if;
  select string_agg(name, ', ' order by price_sale desc), count(*) into piezas, n
    from (select name, price_sale from products where vehiculo_id = p_vehiculo and deleted_at is null and is_active and coalesce(stock,0) > 0
            and part_status not in ('vendida','no_disponible') order by price_sale desc nulls last limit 8) x;
  txt := '🚗 LLEGÓ A DESARME: ' || concat_ws(' ', v.marca, v.modelo, v.motor, case when v.anio_desde is not null then v.anio_desde || coalesce('-' || nullif(v.anio_hasta, v.anio_desde), '') end) || coalesce(' ' || v.color, '') || E'\n\n'
      || case when n > 0 then 'Ya tenemos disponibles: ' || piezas || case when n >= 8 then ' y más.' else '.' end || E'\n\n' else 'Estamos sacando las piezas. Pregunte por la suya.' || E'\n\n' end
      || 'Repuestos originales usados. Piezas mecánicas con 7 días de garantía de funcionamiento; en piezas eléctricas le informamos su estado y las pruebas realizadas antes de comprar.' || E'\n'
      || 'Retiro en La Pintana o envío a todo Chile.' || E'\n\n'
      || '📲 WhatsApp +56 9 5381 7335 · desarmaduriasaravia.cl' || E'\n'
      || '#desarmaduria #repuestos #' || lower(regexp_replace(coalesce(v.marca,''), '\s', '', 'g')) || ' #' || lower(regexp_replace(coalesce(v.modelo,''), '[\s-]', '', 'g')) || ' #repuestosusados #lapintana #santiago';
  insert into agente_tareas (agente, accion, entidad_tipo, entidad_id, requiere_aprobacion, estado_aprobacion, propuesta, salida)
  values ('redes_sociales', 'proponer_post_desarme', 'vehiculo', p_vehiculo::text, true, 'pendiente',
          'Post para Instagram y Facebook (publícalo desde el celular con 1 reel o 3 fotos del auto; aprobar = lo vas a publicar):' || E'\n\n' || txt,
          jsonb_build_object('texto', txt, 'vehiculo', v.codigo, 'piezas', n, 'fotos', v.images))
  returning id into tid;
  return jsonb_build_object('tarea', tid);
end $$;
-- Solo la llama el trigger trg_redes_vehiculo (security definer): nadie de afuera la ejecuta.
revoke execute on function public.redes_post_desarme(bigint) from public, anon, authenticated;
grant execute on function public.redes_post_desarme(bigint) to service_role;

create or replace function public._warranty_default()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.warranty is null or new.warranty ~* '^sin garant[ií]a \(repuesto usado\)' then
    new.warranty := case when public._es_electrico(new.name)
      then 'Pieza eléctrica/electrónica usada: su estado y las pruebas realizadas se informan antes de la compra.'
      else 'Garantía de funcionamiento 7 días' end;
  end if;
  return new;
end $$;

-- Textos ya guardados: solo las frases automáticas exactas. El texto anterior queda en metadata.warranty_previa
-- para que el rollback lo devuelva exacto.
update public.products
   set metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('warranty_previa', warranty),
       warranty = 'Pieza eléctrica/electrónica usada: su estado y las pruebas realizadas se informan antes de la compra.'
 where warranty in ('Sin garantía posventa (pieza eléctrica/electrónica). Venía funcionando en el vehículo y se prueba antes de la entrega.',
                    'Sin garantía posventa (pieza eléctrica/electrónica). Se prueba antes de la entrega y se envía video.',
                    'Sin garantía posventa (eléctrico). Se prueba antes de la entrega.',
                    'Sin garantía posventa (pieza eléctrica). Se prueba antes de la entrega y se envía video.');

-- Borradores de post pendientes (aún no aprobados) con el texto viejo.
update public.agente_tareas set
  propuesta = replace(replace(propuesta,
      'Pregunta por la tuya.', 'Pregunte por la suya.'),
      'Repuestos originales, revisados, con garantía de funcionamiento de 7 días (excepto piezas eléctricas, que se prueban con video).',
      'Repuestos originales usados. Piezas mecánicas con 7 días de garantía de funcionamiento; en piezas eléctricas le informamos su estado y las pruebas realizadas antes de comprar.'),
  salida = jsonb_set(salida, '{texto}', to_jsonb(replace(replace(salida->>'texto',
      'Pregunta por la tuya.', 'Pregunte por la suya.'),
      'Repuestos originales, revisados, con garantía de funcionamiento de 7 días (excepto piezas eléctricas, que se prueban con video).',
      'Repuestos originales usados. Piezas mecánicas con 7 días de garantía de funcionamiento; en piezas eléctricas le informamos su estado y las pruebas realizadas antes de comprar.')))
 where agente = 'redes_sociales' and accion = 'proponer_post_desarme' and coalesce(estado_aprobacion,'pendiente') = 'pendiente'
   and salida ? 'texto';
