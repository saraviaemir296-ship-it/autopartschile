-- Sistema de ingreso de autos (02-12-2026; paso Scanner y choques y enlaces a /admin/ingreso-auto.html): en qué paso va cada auto, qué falta y quién lo hace.
-- Meta: auto nuevo con sus 20 piezas más caras publicadas en 72 horas.
create or replace function public.ingreso_autos_estado()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  out jsonb := '[]'::jsonb;
  v record; pasos jsonb; hechos int; siguiente jsonb;
  n_piezas int; n_precio int; n_prop int; n_desm int; n_desm_solo int; n_desm_ubic int;
  top_foto int; top_oem int; top_n int; n_web int; n_grupos int; n_ml int;
  f_ingreso date; dias int;
begin
  if not (auth.uid() is null or public.is_staff()) then raise exception 'no autorizado'; end if;

  for v in
    select * from vehiculos
    where is_active or coalesce(en_desarme, false) or created_at > now() - interval '120 days'
    order by coalesce(fecha_ingreso, created_at::date) desc, id desc
  loop
    select count(*), count(*) filter (where price_sale > 0),
           count(*) filter (where part_status in ('desmontada','vendida')),
           count(*) filter (where part_status = 'desmontada'),
           count(*) filter (where part_status = 'desmontada' and coalesce(ubicacion_fisica,'') <> ''),
           count(*) filter (where is_active and price_sale > 0 and part_status not in ('vendida','no_disponible')),
           count(*) filter (where metadata ? 'precio_propuesto')
      into n_piezas, n_precio, n_desm, n_desm_solo, n_desm_ubic, n_web, n_prop
    from products where vehiculo_id = v.id and deleted_at is null;

    select count(*),
           count(*) filter (where jsonb_array_length(case when jsonb_typeof(to_jsonb(images)) = 'array' then to_jsonb(images) else '[]'::jsonb end) > 0),
           count(*) filter (where coalesce(oem_number,'') <> '')
      into top_n, top_foto, top_oem
    from (select * from products where vehiculo_id = v.id and deleted_at is null and part_status <> 'no_disponible'
          order by price_sale desc nulls last limit 20) t;

    select (select count(*) from grupos_publicaciones where vehiculo_id = v.id and estado in ('publicado','publicada'))
         + (select count(*) from grupos_cola where vehiculo_id = v.id and estado = 'publicado')
      into n_grupos;
    select count(*) into n_ml from products where vehiculo_id = v.id and deleted_at is null and meli_item_id is not null and meli_status = 'active';

    f_ingreso := coalesce(v.fecha_ingreso, v.created_at::date);
    dias := (now() at time zone 'America/Santiago')::date - f_ingreso;

    pasos := jsonb_build_array(
      jsonb_build_object('clave','datos','paso','Datos del auto','quien','Emir',
        'ok', coalesce(v.marca,'')<>'' and coalesce(v.modelo,'')<>'' and coalesce(v.motor,'')<>'' and v.anio_desde is not null and coalesce(v.transmision,'')<>'' and coalesce(v.color,'')<>'',
        'detalle', 'marca, modelo, motor, año, transmisión y color', 'url', '/admin/ingreso-auto.html?id=' || v.id || '#s1'),
      jsonb_build_object('clave','patente_vin','paso','Patente y VIN','quien','Recibe',
        'ok', coalesce(v.patente,'')<>'' and coalesce(v.vin,'')<>'',
        'detalle', case when coalesce(v.patente,'')='' and coalesce(v.vin,'')='' then 'faltan los dos' when coalesce(v.vin,'')='' then 'falta el VIN' when coalesce(v.patente,'')='' then 'falta la patente' else 'listo' end,
        'url', '/admin/ingreso-auto.html?id=' || v.id || '#s1'),
      jsonb_build_object('clave','costo','paso','Costo de compra','quien','Emir',
        'ok', coalesce(v.costo_compra,0) > 0, 'detalle', case when coalesce(v.costo_compra,0) > 0 then 'cargado' else 'sin costo: no se sabe cuánto deja' end,
        'url', '/admin/ingreso-auto.html?id=' || v.id || '#s1'),
      jsonb_build_object('clave','fotos_auto','paso','Fotos del auto','quien','Recibe',
        'ok', jsonb_array_length(case when jsonb_typeof(v.images)='array' then v.images else '[]'::jsonb end) >= 2,
        'detalle', jsonb_array_length(case when jsonb_typeof(v.images)='array' then v.images else '[]'::jsonb end) || ' foto(s); mínimo 2 (auto entero y motor)', 'url', '/admin/ingreso-auto.html?id=' || v.id || '#s1'),
      jsonb_build_object('clave','revision','paso','Scanner y choques','quien','Recibe',
        'ok', v.revision_at is not null or f_ingreso < date '2026-12-01',   -- los autos anteriores al paso nuevo no quedan atrasados por él
        'detalle', case when v.revision_at is null and f_ingreso < date '2026-12-01' then 'auto anterior a este paso'
                        when v.revision_at is null then 'falta pasar el scanner y revisar choques'
                        else jsonb_array_length(coalesce(v.scanner_codigos,'[]'::jsonb)) || ' código(s) · ' || jsonb_array_length(coalesce(v.danos,'[]'::jsonb)) || ' zona(s) con daño' end,
        'url', '/admin/ingreso-auto.html?id=' || v.id || '#s2'),
      jsonb_build_object('clave','despiece','paso','Lista de piezas','quien','Equipo',
        'ok', n_piezas >= 10, 'detalle', n_piezas || ' piezas cargadas', 'url', '/admin/ingreso-auto.html?id=' || v.id || '#s3'),
      jsonb_build_object('clave','precios','paso','Precios (equipo propone, Emir aprueba)','quien','Equipo y Emir',
        'ok', n_piezas > 0 and n_precio >= 0.9 * n_piezas, 'detalle', n_precio || ' de ' || n_piezas || ' con precio' || case when n_prop > 0 then ' · ' || n_prop || ' por aprobar' else '' end, 'url', '/admin/ingreso-auto.html?id=' || v.id || '#s3'),
      jsonb_build_object('clave','desmontaje','paso','Piezas desmontadas','quien','Desarme',
        'ok', n_desm >= least(10, n_piezas) and n_piezas > 0, 'detalle', n_desm || ' desmontadas o vendidas', 'url', '/admin/carpeta.html?id=' || v.id),
      jsonb_build_object('clave','ubicacion','paso','Etiqueta y estante','quien','Desarme',
        'ok', n_desm_solo > 0 and n_desm_ubic >= 0.8 * n_desm_solo, 'detalle', n_desm_ubic || ' de ' || n_desm_solo || ' desmontadas con ubicación anotada', 'url', '/admin/etiquetas.html?v=' || v.id),
      jsonb_build_object('clave','fotos_piezas','paso','Fotos de las 20 más caras','quien','Desarme',
        'ok', top_n > 0 and top_foto >= least(15, top_n), 'detalle', top_foto || ' de ' || top_n || ' con foto', 'url', '/admin/hoy.html'),
      jsonb_build_object('clave','oem','paso','N° de parte de las 20 más caras','quien','Desarme',
        'ok', top_n > 0 and top_oem >= least(15, top_n), 'detalle', top_oem || ' de ' || top_n || ' con N° de parte', 'url', '/admin/hoy.html'),
      jsonb_build_object('clave','web','paso','Publicado en la web','quien','Emir',
        'ok', coalesce(v.is_active,false) and n_web > 0, 'detalle', case when not coalesce(v.is_active,false) then 'auto oculto en la web' else n_web || ' piezas a la venta' end,
        'url', '/admin/ingreso-auto.html?id=' || v.id || '#s3'),
      jsonb_build_object('clave','grupos','paso','Auto del día en grupos','quien','Emir',
        'ok', n_grupos > 0, 'detalle', n_grupos || ' publicaciones en grupos', 'url', '/admin/grupos-cola.html'),
      jsonb_build_object('clave','ml','paso','Mercado Libre','quien','Sistema',
        'ok', n_ml > 0, 'detalle', n_ml || ' publicaciones activas', 'url', '/admin/mercadolibre.html')
    );
    select count(*) into hechos from jsonb_array_elements(pasos) p where (p->>'ok')::boolean;
    select p into siguiente from jsonb_array_elements(pasos) p where not (p->>'ok')::boolean
      order by array_position(array['revision','despiece','precios','web','fotos_piezas','desmontaje','grupos','ml','costo','oem','ubicacion','fotos_auto','patente_vin','datos'], p->>'clave') limit 1;   -- primero lo que más vende

    out := out || jsonb_build_object(
      'id', v.id, 'codigo', v.codigo,
      'nombre', trim(concat_ws(' ', v.marca, v.modelo, v.motor, v.color)),
      'anios', concat_ws('-', v.anio_desde, v.anio_hasta),
      'patente', v.patente, 'fecha_ingreso', f_ingreso, 'dias', dias,
      'activo', v.is_active, 'hechos', hechos, 'total', jsonb_array_length(pasos),
      'siguiente', siguiente, 'pasos', pasos,
      'atrasado', dias > 3 and hechos < jsonb_array_length(pasos) - 2);
  end loop;
  return out;
end $$;

revoke execute on function public.ingreso_autos_estado() from public, anon;
grant execute on function public.ingreso_autos_estado() to authenticated, service_role;
