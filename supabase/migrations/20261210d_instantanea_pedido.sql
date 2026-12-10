-- Instantánea contractual por pieza vendida. PREPARADA, NO APLICADA (nivel B).
-- Al insertar una línea de pedido se copia lo que la ficha decía en ese momento: condición, garantía,
-- precio publicado, descripción, compatibilidad y estado declarado. Así un cambio posterior del catálogo
-- no altera lo que se vendió. No rellena pedidos antiguos (no se reconstruyen contratos con datos actuales)
-- y no cambia precios, stock ni pagos.
begin;

create or replace function public.order_items_instantanea()
returns trigger language plpgsql security definer set search_path = public as $$
declare p products;
begin
  if new.metadata ? 'instantanea' then return new; end if;   -- nunca se sobrescribe
  select * into p from products where id = new.product_id or (new.product_id is null and sku = new.sku) limit 1;
  new.metadata := coalesce(new.metadata, '{}'::jsonb) || jsonb_build_object('instantanea', jsonb_build_object(
    'capturada_at', now(),
    'product_id', p.id,
    'sku', coalesce(p.sku, new.sku),
    'nombre', coalesce(p.name, new.name),
    'condicion', case
        when p.condicion ~* '^nuev' then 'nuevo'
        when p.condicion ~* '^usad' then 'usado'
        when p.condicion ~* '^(reacond|refacc)' then 'reacondicionado'
        else 'no_informada' end,                              -- nunca «usado» por defecto
    'garantia', p.warranty,
    'precio_publicado', p.price_sale,
    'precio_cobrado', new.unit_price,
    'descripcion', left(p.description, 4000),
    'estado_declarado', p.metadata->>'nota_estado',
    'compatibilidad', p.vehicle_compatibility,
    'encontrada', p.id is not null));
  return new;
end $$;

drop trigger if exists trg_order_items_instantanea on public.order_items;
create trigger trg_order_items_instantanea before insert on public.order_items
  for each row execute function public.order_items_instantanea();

-- Las líneas con instantánea no se pueden reescribir después.
create or replace function public.order_items_instantanea_inmutable()
returns trigger language plpgsql as $$
begin
  if old.metadata ? 'instantanea' and (new.metadata->'instantanea') is distinct from (old.metadata->'instantanea') then
    raise exception 'La instantánea contractual de una venta no se modifica';
  end if;
  return new;
end $$;
drop trigger if exists trg_order_items_instantanea_inmutable on public.order_items;
create trigger trg_order_items_instantanea_inmutable before update on public.order_items
  for each row execute function public.order_items_instantanea_inmutable();

commit;
-- Reversión no destructiva: quitar los dos disparadores. Las instantáneas ya guardadas se conservan.
