-- Rollback de 20261216_despiece_exhaustivo.sql — deja la base como estaba en producción el 16-12-2026.
-- Las definiciones de generar_despiece y aplicar_despiece de abajo se copiaron de producción con pg_get_functiondef (16-12),
-- con una sola diferencia en generar_despiece: el permiso endurecido de 20261216a (session_user), para no reabrir ese hueco.
-- Probado en local: supabase/tests/despiece/run.sh aplica la migración, este rollback, y comprueba que todo vuelve a funcionar.
--
-- Piezas TEÓRICAS creadas por el despiece nuevo: quedan ocultas, sin precio y con stock 0. No se borran (borrar inventario
-- es irreversible y lo decide Emir). Para revisarlas: select count(*) from products where metadata->>'existencia' = 'teorica';
-- Sin el candado, nada impide publicarlas a mano: no tienen precio ni foto, y el botón Publicar de despiece.html exige precio.
begin;

-- 1) Candado y funciones nuevas (primero lo que depende de las reglas)
drop trigger if exists products_candado_existencia on public.products;
drop function if exists public.products_candado_existencia();
drop function if exists public.despiece_tareas(bigint);
drop function if exists public.etiqueta_marcar(bigint[]);
drop function if exists public.pieza_existencia(bigint, text, text);
drop function if exists public.aplicar_despiece(bigint);
drop function if exists public.generar_despiece(bigint, boolean);
drop function if exists public.nombre_pieza_puntaje(text, public.part_catalog);
drop function if exists public.vehiculo_normalizado(public.vehiculos);
drop function if exists public.despiece_autorizado();
drop function if exists public.regla_faltantes(jsonb, jsonb, public.vehiculos);
drop function if exists public.regla_estado(jsonb, jsonb, public.vehiculos);
drop function if exists public.regla_clave(text, jsonb, public.vehiculos);

-- 2) Funciones originales (firma y tipo de retorno de antes)
create or replace function public.generar_despiece(p_vehiculo_id bigint, p_preview boolean default true)
 returns table(catalog_id integer, sistema text, pieza text, lado text, sku text, nombre text, precio_sugerido numeric, existente_id bigint)
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v public.vehiculos; anios text; base text;
begin
  if not (public.is_staff() or auth.role() = 'service_role' or session_user in ('postgres','supabase_admin')) then
    raise exception 'no autorizado';
  end if;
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
    where c.activo
      and public.vehiculo_cumple(c.solo_si, v, 'todas')
      and not public.vehiculo_cumple(c.no_si, v, 'alguna')
  ), cand as (
    select p.*,
      (select pr.id from public.products pr
        where pr.vehiculo_id = v.id and pr.deleted_at is null
          and (pr.catalog_id = p.cid or (pr.catalog_id is null and public.nombre_es_pieza(pr.name, p.cat)))
          and (p.clado is null or pr.lado = p.clado or (pr.lado is null and public.txt_norm(pr.name) ~ (case p.clado when 'izquierdo' then '\m(izq|izquierd|lh|piloto|conductor)' else '\m(der|derech|rh|copiloto|acompanante)' end)))
        order by (pr.catalog_id = p.cid) desc nulls last, pr.id limit 1) as ex_id
    from piezas p
  )
  select c.cid, c.csis, c.cpz, c.clado,
    v.codigo || '-' || lpad(c.cid::text,3,'0') || case c.clado when 'izquierdo' then 'I' when 'derecho' then 'D' else '' end,
    c.cpz || coalesce(' lado ' || c.clado, '') || ' ' || base,
    c.cps, c.ex_id
  from cand c order by c.cord, c.clado nulls first;
end $function$;

create or replace function public.aplicar_despiece(p_vehiculo_id bigint)
 returns table(creadas integer, vinculadas integer)
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v public.vehiculos; r record; nc int := 0; nv int := 0; anios text; slug_base text;
begin
  if not (public.is_staff() or auth.role() = 'service_role') then
    raise exception 'no autorizado';
  end if;
  select * into v from public.vehiculos where id = p_vehiculo_id;
  anios := case when v.anio_desde is null then null when v.anio_hasta is null or v.anio_hasta = v.anio_desde then v.anio_desde::text else v.anio_desde || '-' || v.anio_hasta end;
  for r in select * from public.generar_despiece(p_vehiculo_id, true) loop
    if r.existente_id is not null then
      update public.products set catalog_id = r.catalog_id, lado = coalesce(lado, r.lado)
        where id = r.existente_id and catalog_id is null;
      if found then nv := nv + 1; end if;
      continue;
    end if;
    slug_base := lower(regexp_replace(regexp_replace(translate(r.nombre,'áéíóúüñÁÉÍÓÚÜÑ','aeiouunAEIOUUN'),'[^a-zA-Z0-9]+','-','g'),'(^-|-$)','','g'));
    insert into public.products (sku, name, brand, category, vehicle_compatibility, price_sale, stock, is_own_stock, is_active,
      slug, seo_title, meta_description, description, tags, vehiculo_cod, vehiculo_id, catalog_id, lado, part_status, metadata)
    values (r.sku, r.nombre, v.marca, r.sistema,
      jsonb_build_object('make', v.marca, 'model', v.modelo, 'years', anios, 'engine', v.motor),
      null, 1, true, false,
      left(slug_base, 90) || '-' || lower(r.sku),
      left(r.nombre, 60),
      left('Compra ' || lower(r.pieza) || coalesce(' lado ' || r.lado, '') || ' original usado para ' || v.marca || ' ' || v.modelo || coalesce(' ' || anios, '') || '. Repuesto de desarme revisado, despacho a todo Chile y pago con Webpay.', 158),
      r.pieza || coalesce(' lado ' || r.lado, '') || ' original usado, retirado de un ' || v.marca || ' ' || v.modelo || coalesce(' ' || v.motor, '') || coalesce(' ' || anios, '') || ' en desarme. Compatible con el mismo modelo y motor; confirma con tu patente o N° OEM antes de comprar.',
      (select array_agg(t) from unnest(string_to_array((select como_busca from public.part_catalog where id = r.catalog_id), ',')) t),
      v.codigo, v.id, r.catalog_id, r.lado, 'en_vehiculo', jsonb_build_object('origen','despiece','precio_sugerido', r.precio_sugerido))
    on conflict (sku) do nothing;
    if found then nc := nc + 1; end if;
  end loop;
  return query select nc, nv;
end $function$;

revoke execute on function public.generar_despiece(bigint, boolean) from public, anon;
revoke execute on function public.aplicar_despiece(bigint) from public, anon;
grant execute on function public.generar_despiece(bigint, boolean) to authenticated, service_role;
grant execute on function public.aplicar_despiece(bigint) to authenticated, service_role;

-- 3) Catálogo: reglas que la función vieja (vehiculo_cumple) no entiende vuelven a su forma original
update public.part_catalog set solo_si = '{"tiene":"at"}' where id = 61 and solo_si = '{"tiene_in":["at","cvt","dct","amt"]}'::jsonb;
update public.part_catalog set solo_si = '{"carroceria":"pickup"}' where id = 183 and solo_si = '{}'::jsonb;
-- Piezas nuevas (id > 183: la migración se detiene si el catálogo tenía más) y las 15 reactivadas (estaban apagadas el 16-12):
-- se desactivan, no se borran (products.catalog_id puede apuntarlas).
update public.part_catalog set activo = false where id > 183;
update public.part_catalog set activo = false where id in (7,8,15,16,24,26,27,28,41,136,137,140,142,157,165);
-- Las columnas nuevas de vehiculos y part_catalog quedan: no estorban a las funciones viejas y conservan datos.

commit;
