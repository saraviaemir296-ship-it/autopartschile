-- Pantalla Hoy (02-12-2026): qué desmontar primero y marcarlo con un toque.
-- Meta del ingreso: las 20 piezas más caras de cada auto nuevo, desmontadas, con foto y publicadas en 72 horas.

-- Lista: las piezas más caras que siguen en el auto, de los autos llegados en los últimos 30 días (o en desarme).
drop function if exists public.empleado_desmontar_lista(int);
create or replace function public.empleado_desmontar_lista(p_por_auto int default 8, p_con_motor boolean default false)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  return coalesce((
    select jsonb_agg(a order by a->>'fecha' desc, a->>'auto') from (
      select jsonb_build_object(
        'vehiculo_id', v.id,
        'auto', trim(concat_ws(' ', v.marca, v.modelo, v.motor, v.color)),
        'fecha', coalesce(v.fecha_ingreso, v.created_at::date),
        'dias', (now() at time zone 'America/Santiago')::date - coalesce(v.fecha_ingreso, v.created_at::date),
        'desmontadas', (select count(*) from products d where d.vehiculo_id = v.id and d.deleted_at is null and d.part_status in ('desmontada','vendida')),
        'piezas', (select jsonb_agg(jsonb_build_object('id', t.id, 'sku', t.sku, 'name', t.name, 'price_sale', t.price_sale) order by t.price_sale desc nulls last)
                   from (select id, sku, name, price_sale from products
                         where vehiculo_id = v.id and deleted_at is null and part_status = 'en_vehiculo' and coalesce(stock, 1) > 0
                           -- Motor, culata y caja se quedan en el auto (se muestran funcionando) salvo que Emir pida lo contrario.
                           and (p_con_motor or name !~* '^\s*(motor|culata|block|caja (de cambios|autom|mec)|transmisi|transfer)')
                         order by price_sale desc nulls last limit greatest(1, least(p_por_auto, 20))) t)
      ) a
      from vehiculos v
      where (coalesce(v.fecha_ingreso, v.created_at::date) >= (now() at time zone 'America/Santiago')::date - 30 or coalesce(v.en_desarme, false))
        and exists (select 1 from products p where p.vehiculo_id = v.id and p.deleted_at is null and p.part_status = 'en_vehiculo'
                    and (p_con_motor or p.name !~* '^\s*(motor|culata|block|caja (de cambios|autom|mec)|transmisi|transfer)'))
    ) x
  ), '[]'::jsonb);
end $$;

-- Marcar una pieza como desmontada (y, si se escribe, en qué estante quedó). Solo pasa de "en el auto" a "desmontada".
create or replace function public.empleado_desmontar(p_id bigint, p_ubicacion text default null)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  update products
     set part_status = 'desmontada',
         ubicacion_fisica = coalesce(nullif(btrim(p_ubicacion), ''), ubicacion_fisica),
         metadata = coalesce(metadata, '{}'::jsonb) || jsonb_build_object('desmontada_at', now(), 'desmontada_por', auth.uid()),
         updated_at = now()
   where id = p_id and deleted_at is null and part_status = 'en_vehiculo';
  return found;
end $$;

revoke execute on function public.empleado_desmontar_lista(int, boolean) from public, anon;
revoke execute on function public.empleado_desmontar(bigint, text) from public, anon;
grant execute on function public.empleado_desmontar_lista(int, boolean) to authenticated, service_role;
grant execute on function public.empleado_desmontar(bigint, text) to authenticated, service_role;
