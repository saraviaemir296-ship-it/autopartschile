-- Esquema mínimo y DESECHABLE que reproduce lo que hay en producción (16-12-2026) para probar el despiece.
-- Nunca se corre en producción. Funciones copiadas de pg_get_functiondef del proyecto.
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql as $$ select null::uuid $$;
create or replace function auth.role() returns text language sql as $$ select coalesce(nullif(current_setting('test.role', true), ''), 'service_role') $$;
create or replace function public.is_admin() returns boolean language sql as $$ select coalesce(nullif(current_setting('test.admin', true), ''), 'true')::boolean $$;
create or replace function public.is_staff() returns boolean language sql as $$ select coalesce(nullif(current_setting('test.staff', true), ''), 'true')::boolean $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role service_role; exception when duplicate_object then null; end $$;

create table public.vehiculos (
  id bigserial primary key, codigo text unique, marca text, modelo text, motor text, anio_desde int, anio_hasta int,
  transmision text, traccion text, combustible text, transmisiones text[], direccion text, frenos_traseros text,
  turbo boolean default false, hibrido boolean default false, puertas int, carroceria text, confianza text,
  estado text, en_desarme boolean, patente text, vin text, updated_at timestamptz default now());

create table public.part_catalog (
  id serial primary key, sistema text, pieza text, como_busca text, solo_si jsonb default '{}', no_si jsonb default '{}',
  por_lado boolean default false, orden int, precio_sugerido numeric, activo boolean default true);

create table public.products (
  id bigserial primary key, sku text not null unique, name text not null, brand text, category text,
  vehicle_compatibility jsonb default '[]', price_sale numeric, stock int default 0, is_own_stock boolean default true,
  is_active boolean default true, slug text, seo_title text, meta_description text, description text, tags text[],
  vehiculo_cod text, vehiculo_id bigint, catalog_id int, lado text,
  part_status text not null default 'desmontada' check (part_status in ('en_vehiculo','desmontada','reservada','vendida','no_disponible')),
  precio_estado text not null default 'fijado', precio_sugerido numeric, images jsonb default '[]', oem_number varchar,
  ubicacion_fisica text, metadata jsonb default '{}', deleted_at timestamptz, created_at timestamptz default now(),
  updated_at timestamptz default now());

create or replace function public.txt_norm(s text) returns text language sql immutable as $f$
  select lower(translate(coalesce(s,''),'áéíóúüñÁÉÍÓÚÜÑ','aeiouunAEIOUUN')) $f$;

create or replace function public.catalog_terms(c part_catalog) returns text[] language sql stable as $f$
  select array_agg(distinct t) from (
    select trim(public.txt_norm(x)) t
    from unnest(string_to_array(coalesce(c.como_busca,'') || ',' || split_part(c.pieza,' / ',1), ',')) x
  ) s
  where length(t) >= 4
    and (position(' ' in t) > 0 or t not in ('motor','foco','tapa','bomba','sensor','caja','modulo','puerta','vidrio','espejo','manilla','disco','eje','radio','tensor','panel','volante','llave','frontal','techo','consola','arranque','selector','maleta','turbo'))
$f$;

create or replace function public.nombre_es_pieza(p_name text, c part_catalog) returns boolean language sql stable as $f$
  select public.txt_norm(p_name) !~ '(\+|\mkit\M|\mconjunto\M|\mcon\M)'
     and exists (select 1 from unnest(public.catalog_terms(c)) t where public.txt_norm(p_name) ~ ('^\s*' || t || '\M'))
$f$;

create or replace function public.vehiculo_cumple(cond jsonb, v vehiculos, modo text) returns boolean language plpgsql stable as $f$
declare k text; val jsonb; ok boolean; hits int := 0; n int := 0;
begin
  for k, val in select * from jsonb_each(coalesce(cond,'{}'::jsonb)) loop
    n := n + 1;
    ok := case k
      when 'turbo' then coalesce(v.turbo,false) = (val #>> '{}')::boolean
      when 'hibrido' then coalesce(v.hibrido,false) = (val #>> '{}')::boolean
      when 'traccion' then v.traccion = val #>> '{}'
      when 'traccion_in' then v.traccion in (select jsonb_array_elements_text(val))
      when 'direccion' then v.direccion = val #>> '{}'
      when 'combustible' then v.combustible = val #>> '{}'
      when 'frenos_traseros' then v.frenos_traseros = val #>> '{}'
      when 'carroceria' then v.carroceria = val #>> '{}'
      when 'tiene' then (val #>> '{}') = any(coalesce(v.transmisiones,'{}'))
      when 'puertas_min' then coalesce(v.puertas,5) >= (val #>> '{}')::int
      else false end;
    if ok then hits := hits + 1; end if;
  end loop;
  if modo = 'todas' then return hits = n; end if;
  return hits > 0;
end $f$;

-- generar_despiece y aplicar_despiece tal como están en producción (la migración nueva los reemplaza).
create or replace function public.generar_despiece(p_vehiculo_id bigint, p_preview boolean default true)
returns table(catalog_id integer, sistema text, pieza text, lado text, sku text, nombre text, precio_sugerido numeric, existente_id bigint)
language plpgsql security definer set search_path to 'public' as $f$
declare v public.vehiculos; anios text; base text;
begin
  select * into v from public.vehiculos where id = p_vehiculo_id;
  if not found then raise exception 'vehículo % no existe', p_vehiculo_id; end if;
  if v.codigo is null or v.traccion is null or v.combustible is null or v.direccion is null or v.frenos_traseros is null or coalesce(array_length(v.transmisiones,1),0) = 0 then
    raise exception 'Faltan datos de mecánica del vehículo (código, tracción, combustible, caja, dirección, frenos traseros)';
  end if;
  anios := case when v.anio_desde is null then '' when v.anio_hasta is null or v.anio_hasta = v.anio_desde then v.anio_desde::text else v.anio_desde || '-' || v.anio_hasta end;
  base := trim(v.marca || ' ' || v.modelo || ' ' || coalesce(v.motor,'') || ' ' || anios);
  return query
  with piezas as (
    select c as cat, c.id as cid, c.sistema as csis, c.pieza as cpz, c.orden as cord, c.precio_sugerido as cps, l.lado as clado
    from public.part_catalog c
    cross join lateral (select unnest(case when c.por_lado then array['izquierdo','derecho'] else array[null::text] end) as lado) l
    where c.activo and public.vehiculo_cumple(c.solo_si, v, 'todas') and not public.vehiculo_cumple(c.no_si, v, 'alguna')
  ), cand as (
    select p.*, (select pr.id from public.products pr where pr.vehiculo_id = v.id and pr.deleted_at is null
          and (pr.catalog_id = p.cid or (pr.catalog_id is null and public.nombre_es_pieza(pr.name, p.cat)))
          and (p.clado is null or pr.lado = p.clado or (pr.lado is null and public.txt_norm(pr.name) ~ (case p.clado when 'izquierdo' then '\m(izq|izquierd|lh|piloto|conductor)' else '\m(der|derech|rh|copiloto|acompanante)' end)))
        order by (pr.catalog_id = p.cid) desc nulls last, pr.id limit 1) as ex_id
    from piezas p)
  select c.cid, c.csis, c.cpz, c.clado,
    v.codigo || '-' || lpad(c.cid::text,3,'0') || case c.clado when 'izquierdo' then 'I' when 'derecho' then 'D' else '' end,
    c.cpz || coalesce(' lado ' || c.clado, '') || ' ' || base, c.cps, c.ex_id
  from cand c order by c.cord, c.clado nulls first;
end $f$;

create or replace function public.aplicar_despiece(p_vehiculo_id bigint) returns table(creadas integer, vinculadas integer)
language plpgsql security definer set search_path to 'public' as $f$ begin return query select 0, 0; end $f$;

create table public._cat_carga (id int, sistema text, pieza text, como_busca text, solo_si text, no_si text, por_lado text, orden int, precio text, activo text);
