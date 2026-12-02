-- 02-12-2026 · Publicación diaria por auto en grupos de Facebook ("auto del día").
-- Por qué: la cola por pieza tiene 1.837 publicaciones (a 30/día son 2 meses) y repetir cada pieza en cada grupo
-- es lo que Facebook marca como spam. Un auto por grupo a la semana, con un tema distinto cada día, rinde más y arriesga menos.
-- Reglas: solo autos en desarme activos, con foto y ≥3 piezas disponibles; tema rota (general / motor / carrocería / interior);
-- 2 grupos por auto por día; el mismo auto no se repite en un grupo antes de 7 días; tope diario crm_settings.grupos_autos_dia (20);
-- lo que nadie publicó en 2 días se vence. Datos solo de la BD: precio solo si está fijado; sin la palabra garantía (varía por pieza).

insert into crm_settings (key, value) values ('grupos_autos_dia', '20'::jsonb) on conflict (key) do nothing;
-- Tope total de publicaciones en grupos por día: estaba en 1000 (sin tope real). 30 con 60-120 s entre cada una.
update crm_settings set value = '30'::jsonb where key = 'grupos_max_dia';

create or replace function public.grupos_auto_del_dia(p_dry boolean default false)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  v record; g record; n int := 0; max_total int; dia int; t int; intento int;
  cats text[]; piezas text; fotos text[]; vfoto text; veh text; cab text; txt text; link text;
  mods text[]; marca text; variante text; puestos int; plan jsonb := '[]'::jsonb;
begin
  if auth.uid() is not null and not public.is_staff() then raise exception 'no autorizado'; end if;
  select coalesce((value #>> '{}')::int, 20) into max_total from crm_settings where key = 'grupos_autos_dia';
  max_total := coalesce(max_total, 20);
  if not p_dry then
    update grupos_cola set estado = 'salteado', terminado_at = now(), detalle = 'Auto del día vencido: nadie lo publicó en 2 días'
     where estado = 'pendiente' and product_id is null and detalle like 'Auto del día%' and aprobado_at < now() - interval '2 days';
  end if;
  dia := (now() at time zone 'America/Santiago')::date - date '2026-01-01';

  for v in
    select ve.*, (select max(gc.aprobado_at) from grupos_cola gc where gc.vehiculo_id = ve.id and gc.product_id is null) ult
      from vehiculos ve
     where ve.estado = 'en_desarme' and ve.is_active
       and jsonb_typeof(ve.images) = 'array' and jsonb_array_length(ve.images) > 0
       and (select count(*) from products p where p.vehiculo_id = ve.id and p.deleted_at is null and p.is_active
              and coalesce(p.stock, 0) > 0 and p.part_status not in ('vendida','no_disponible')) >= 3
     order by ult nulls first, ve.fecha_ingreso desc nulls last, ve.id desc
  loop
    exit when n >= max_total;
    veh := concat_ws(' ', v.marca, v.modelo, v.motor,
             case when v.anio_desde is not null then v.anio_desde || coalesce('-' || nullif(v.anio_hasta, v.anio_desde), '') end);
    t := (dia + v.id) % 4 + 1;
    piezas := null;
    for intento in 1..2 loop
      cats := case t when 2 then array['Motores y componentes','Cajas de cambio y transmisión','Refrigeración','Combustible','Aire acondicionado y calefacción','Suspensión y ejes','Dirección','Frenos']
                     when 3 then array['Carrocería','Parachoques','Puertas y portalón','Espejos','Ópticos y focos','Vidrios y alzavidrios']
                     when 4 then array['Interior','Eléctrico y electrónica','Airbags y seguridad']
                     else null end;
      select string_agg('• ' || x.name || case when x.precio_estado = 'fijado' and x.price_sale > 0 then ' · ' || public.fmt_clp(x.price_sale) else '' end, E'\n' order by x.orden),
             array_remove(array_agg(x.foto order by x.orden), null)
        into piezas, fotos
        from (select p.name, p.precio_estado, p.price_sale,
                     case when jsonb_typeof(p.images) = 'array' and jsonb_array_length(p.images) > 0 then p.images->>0 end foto,
                     row_number() over (order by (jsonb_typeof(p.images) = 'array' and jsonb_array_length(p.images) > 0) desc, p.price_sale desc nulls last) orden
                from products p
               where p.vehiculo_id = v.id and p.deleted_at is null and p.is_active and coalesce(p.stock, 0) > 0
                 and p.part_status not in ('vendida','no_disponible') and (cats is null or p.category = any(cats))
               order by orden limit 6) x;
      exit when piezas is not null;
      t := 1;
    end loop;
    continue when piezas is null;

    vfoto := v.images->>0;
    fotos := array_prepend(vfoto, coalesce(fotos[1:3], '{}'));
    fotos := (select array_agg(case when f ~ '^https?://' then f else 'https://autopartschile.cl' || case when f like '/%' then '' else '/' end || f end)
                from unnest(fotos) f where nullif(f, '') is not null);
    cab := case t when 2 then '🔧 Motor y mecánica: ' || veh
                  when 3 then '🚪 Carrocería y luces: ' || veh
                  when 4 then '🪑 Interior y electrónica: ' || veh
                  else '🚗 En desarme: ' || veh end;
    link := 'https://autopartschile.cl/vehiculo?slug=' || coalesce(v.slug, '') || '&utm_source=facebook&utm_medium=grupo&utm_campaign=auto-del-dia';
    txt := cab || E'\n\nDisponibles hoy:\n' || piezas || E'\n\nY más piezas de este auto: pregunte por la suya.' ||
           E'\nOriginales usados y revisados. Las piezas eléctricas se prueban antes de la entrega y le mandamos video.' ||
           E'\nEnvíos a todo Chile o retiro en La Pintana. WhatsApp +56 9 5381 7335\n' ||
           case when v.slug is not null then link || E'\n' else '' end ||
           'Desarmaduría Saravia · Av. Lo Blanco 1072, La Pintana';

    mods := public.grupos_modelos(coalesce(v.modelo, ''));
    marca := lower(coalesce(v.marca, ''));
    variante := lower(coalesce(v.modelo, '') || ' ' || coalesce(v.motor, ''));
    puestos := 0;
    for g in
      select gf.id, gf.nombre from grupos_facebook gf
       where gf.activo and not coalesce(gf.composer_vender, false)
         and (gf.modelo_clave = any(mods) or (gf.modelo_clave = marca and marca <> ''))
         and (gf.solo_variante is null or variante ~ gf.solo_variante
              or (gf.solo_variante = '2005-2010' and coalesce(v.anio_desde, 0) between 2005 and 2010)
              or (gf.solo_variante = '2006-2012' and coalesce(v.anio_desde, 0) between 2006 and 2012))
         and not exists (select 1 from grupos_cola c where c.grupo_id = gf.id and c.vehiculo_id = v.id and c.product_id is null
                           and c.estado in ('pendiente','publicando','publicado','pendiente_admin') and c.aprobado_at > now() - interval '7 days')
       order by (select max(c.aprobado_at) from grupos_cola c where c.grupo_id = gf.id and c.vehiculo_id = v.id) nulls first, gf.prioridad, random()
       limit 2
    loop
      exit when n >= max_total;
      if p_dry then
        plan := plan || jsonb_build_object('auto', v.codigo, 'grupo', g.nombre, 'tema', t, 'fotos', coalesce(array_length(fotos, 1), 0), 'texto', txt);
      else
        insert into grupos_cola (grupo_id, product_id, vehiculo_id, texto, fotos, estado, detalle, aprobado_por, aprobado_at)
        values (g.id, null, v.id, txt, coalesce(fotos, '{}'), 'pendiente', 'Auto del día · tema ' || t, null, now());
      end if;
      n := n + 1; puestos := puestos + 1;
    end loop;
  end loop;

  if n > 0 and not p_dry then
    begin
      perform public.notificar('📣 Auto del día: ' || n || ' publicaciones en cola',
        'Abre Claude en Chrome y di "publica la cola de grupos".', '/admin/grupos-cola.html',
        'auto_del_dia:' || (now() at time zone 'America/Santiago')::date);
    exception when others then null; end;
  end if;
  return jsonb_build_object('encolados', n, 'tope', max_total, 'plan', case when p_dry then plan end);
end $$;

revoke execute on function public.grupos_auto_del_dia(boolean) from public, anon, authenticated;
grant execute on function public.grupos_auto_del_dia(boolean) to service_role;

-- La cola entrega primero el auto del día; las piezas siguen con el cupo que queda del tope diario.
do $$
declare d text;
begin
  select pg_get_functiondef(p.oid) into d from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'grupos_cola_siguiente';
  if d is not null and position('order by aprobado_at, id limit 1' in d) > 0 then
    execute replace(d, 'order by aprobado_at, id limit 1', 'order by (product_id is null) desc, aprobado_at, id limit 1');
  end if;
end $$;

-- 08:40 Santiago (horario de verano, UTC-3).
select cron.unschedule('grupos-auto-del-dia') where exists (select 1 from cron.job where jobname = 'grupos-auto-del-dia');
select cron.schedule('grupos-auto-del-dia', '40 11 * * *', $c$select public.grupos_auto_del_dia()$c$);
