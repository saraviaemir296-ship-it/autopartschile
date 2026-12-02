-- PENDIENTE (02-12): todavía NO aplicada en la base; el servidor pidió confirmación (reemplaza precio_nuevo_guardar).
-- 02-12-2026 · "No es exacto, va dependiendo del repuesto" (Emir): el descuento sobre el original nuevo depende del tipo de pieza.
-- Factor = fracción del precio nuevo original (buscado en Google) que se cobra por la usada. Valores de partida; Emir los cambia aquí
-- o pieza por pieza en /admin/precio-nuevo.html (metadata.precio_factor gana sobre la categoría).
create table if not exists public.precio_factor_categoria (
  category text primary key,
  factor numeric not null check (factor > 0 and factor <= 1.5),
  nota text,
  actualizado_at timestamptz not null default now()
);
alter table public.precio_factor_categoria enable row level security;
drop policy if exists pfc_leer on public.precio_factor_categoria;
create policy pfc_leer on public.precio_factor_categoria for select to authenticated using (public.is_staff());
drop policy if exists pfc_cambiar on public.precio_factor_categoria;
create policy pfc_cambiar on public.precio_factor_categoria for all to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.precio_factor_categoria from anon;
grant select, insert, update on public.precio_factor_categoria to authenticated;

insert into public.precio_factor_categoria (category, factor, nota) values
 ('Eléctrico y electrónica', 0.70, 'Sin alternativo barato; se prueba con video'),
 ('Motores y componentes', 0.70, 'Pieza cara, sin alternativo completo'),
 ('Cajas de cambio y transmisión', 0.70, 'Pieza cara, sin alternativo completo'),
 ('Airbags y seguridad', 0.70, 'Sin alternativo'),
 ('Ópticos y focos', 0.65, 'Hay alternativos, pero el original se nota'),
 ('Aire acondicionado y calefacción', 0.65, null),
 ('Dirección', 0.65, null),
 ('Combustible', 0.65, null),
 ('Espejos', 0.60, 'Alternativos baratos'),
 ('Puertas y portalón', 0.60, 'Sin pintar el nuevo; color y estado cuentan'),
 ('Carrocería', 0.60, 'Alternativos baratos'),
 ('Refrigeración', 0.60, 'Alternativos baratos'),
 ('Vidrios y alzavidrios', 0.60, null),
 ('Parachoques', 0.55, 'Alternativos muy baratos'),
 ('Interior', 0.55, 'Desgaste visible'),
 ('Suspensión y ejes', 0.55, 'Pieza de desgaste'),
 ('Frenos', 0.50, 'Pieza de desgaste, alternativos baratos'),
 ('Otros repuestos', 0.60, null),
 ('Vehículo completo', 0.70, null)
on conflict (category) do nothing;

create or replace function public.precio_sugerido_regla(p_product bigint) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare p products; base numeric; hay boolean; f numeric; fu numeric; fs numeric; piso numeric; sug numeric; fcat numeric; origen text;
begin
  if auth.uid() is not null and not public.is_staff() then raise exception 'no autorizado'; end if;
  select * into p from products where id = p_product;
  if p.id is null then return jsonb_build_object('error', 'no existe'); end if;
  base := nullif(p.metadata->>'precio_nuevo_cl', '')::numeric;
  select coalesce((select (value #>> '{}')::numeric from crm_settings where key = 'precio_factor_usado'), 0.70),
         coalesce((select (value #>> '{}')::numeric from crm_settings where key = 'precio_factor_sin_stock'), 0.90),
         coalesce((select (value #>> '{}')::numeric from crm_settings where key = 'precio_piso'), 14990)
    into fu, fs, piso;
  select factor into fcat from precio_factor_categoria where category = p.category;
  hay := coalesce(nullif(p.metadata->>'nuevo_hay_stock', '')::boolean, true);
  if not hay then f := fs; origen := 'sin stock nuevo (decide Emir)';
  elsif nullif(p.metadata->>'precio_factor', '') is not null then f := (p.metadata->>'precio_factor')::numeric; origen := 'esta pieza';
  elsif fcat is not null then f := fcat; origen := 'categoría ' || p.category;
  else f := fu; origen := 'general'; end if;
  if base is null or base <= 0 then
    return jsonb_build_object('sin_referencia', true, 'actual', p.price_sale, 'factor', f, 'factor_origen', origen);
  end if;
  sug := greatest(piso, public.redondear_990(base * f));
  return jsonb_build_object('sugerido', sug, 'precio_nuevo', base, 'factor', f, 'factor_origen', origen, 'hay_stock_nuevo', hay,
    'decide_emir', not hay, 'actual', p.price_sale,
    'dif_pct', case when p.price_sale > 0 then round(100 * (sug - p.price_sale) / p.price_sale, 1) end,
    'fuente', p.metadata->>'precio_nuevo_fuente', 'fecha', p.metadata->>'precio_nuevo_fecha');
end $$;

drop function if exists public.precio_nuevo_guardar(bigint, numeric, boolean, text);
create or replace function public.precio_nuevo_guardar(p_product bigint, p_precio numeric, p_hay_stock boolean, p_fuente text, p_factor numeric default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_staff() then raise exception 'no autorizado'; end if;
  if p_precio is null or p_precio <= 0 then
    update products set metadata = coalesce(metadata, '{}') - 'precio_nuevo_cl' - 'nuevo_hay_stock' - 'precio_nuevo_fuente' - 'precio_nuevo_fecha' - 'precio_nuevo_por' - 'precio_factor'
     where id = p_product;
  else
    update products set metadata = (coalesce(metadata, '{}') - 'precio_factor') || jsonb_build_object(
        'precio_nuevo_cl', round(p_precio), 'nuevo_hay_stock', coalesce(p_hay_stock, true),
        'precio_nuevo_fuente', left(coalesce(nullif(btrim(p_fuente), ''), 'Google'), 200),
        'precio_nuevo_fecha', to_char(now() at time zone 'America/Santiago', 'YYYY-MM-DD'), 'precio_nuevo_por', auth.uid())
        || case when p_factor is not null and p_factor > 0 and p_factor <= 1.5 then jsonb_build_object('precio_factor', round(p_factor, 2)) else '{}'::jsonb end
     where id = p_product;
  end if;
  return public.precio_sugerido_regla(p_product);
end $$;
revoke execute on function public.precio_nuevo_guardar(bigint, numeric, boolean, text, numeric) from public, anon;
grant execute on function public.precio_nuevo_guardar(bigint, numeric, boolean, text, numeric) to authenticated, service_role;
update public.crm_settings set description = 'Factor general si la categoría no tiene uno (ver precio_factor_categoria). Precio usado = original nuevo buscado en Google × factor.'
 where key = 'precio_factor_usado';
