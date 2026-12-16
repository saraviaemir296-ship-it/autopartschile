-- Endurecer permisos de generar_despiece (versión vigente en producción, misma firma y mismo resultado).
-- Independiente del despiece exhaustivo: se puede aplicar sola y antes. Nivel B (requiere aprobación de Emir).
-- Endurece la condición de acceso de generar_despiece (solo personal del local, service_role o sesión de administración).
-- El resto de la función queda idéntico a la versión en producción.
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
revoke execute on function public.generar_despiece(bigint, boolean) from public, anon;
grant execute on function public.generar_despiece(bigint, boolean) to authenticated, service_role;
