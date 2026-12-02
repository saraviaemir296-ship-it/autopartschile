-- 02-12-2026 · Margen por auto con todas las ventas: atribución venta→auto leída de la descripción de caja (sin tocar la caja),
-- VIN que estaban escritos en notas internas, lote del Celerio mostaza ligado y costo del Swift gris K12M ("el de 750.000").
create table if not exists public.venta_atribucion (
  tx_id bigint primary key,
  vehiculo_id bigint not null references public.vehiculos(id),
  confianza text not null check (confianza in ('alta','media')),
  motivo text not null,
  creado_at timestamptz not null default now()
);
alter table public.venta_atribucion enable row level security;
revoke all on public.venta_atribucion from anon, authenticated;

insert into public.venta_atribucion (tx_id, vehiculo_id, confianza, motivo) values
 (77, 21, 'alta', 'Jeep Grand Cherokee: el único en el sistema'),
 (114, 21, 'alta', 'Jeep Grand Cherokee: el único en el sistema'),
 (88, 45, 'alta', 'Hyundai Santa Fe: el único en el sistema'),
 (62, 17, 'alta', 'Mastervan: la única en el sistema'),
 (213, 37, 'alta', 'Swift plata: el único Swift plata'),
 (220, 37, 'alta', 'Swift plata 1.4: el único Swift 1.4'),
 (243, 37, 'alta', 'Swift 1.4: el único Swift 1.4 en desarme'),
 (238, 38, 'alta', 'Ciaz en desarme; el cliente pidió para Ciaz 2018'),
 (111, 30, 'alta', 'Adicional a #110, que es del Swift gris K12M comprado el 9-nov'),
 (118, 30, 'alta', 'Anula #115 (bomba de bencina del Swift gris K12M)'),
 (119, 30, 'alta', 'Corrige #115 (Swift gris K12M)'),
 (127, 30, 'media', '"Lote Swift pendiente" = Swift comprado el 9-nov (#110/#115)'),
 (147, 30, 'media', '"Lote Swift pendiente" = Swift comprado el 9-nov (#110/#115)'),
 (189, 30, 'alta', 'Swift gris oscuro "el de 750.000"'),
 (190, 30, 'alta', 'Anula #189 (Swift gris oscuro)'),
 (192, 30, 'alta', 'Swift gris oscuro "el de 750.000"'),
 (197, 30, 'alta', 'Swift gris oscuro "el de 750.000"'),
 (200, 30, 'alta', 'Swift 1.2 gris oscuro "el de 750.000"'),
 (201, 30, 'alta', 'Swift gris "el de 750.000"')
on conflict (tx_id) do nothing;

-- VIN que ya estaban escritos en las notas del auto.
update public.vehiculos set vin = 'MA3ZC62S8JAC76809' where id = 30 and nullif(btrim(vin), '') is null;
update public.vehiculos set vin = 'WAUZZZ8E86A153663' where id = 41 and nullif(btrim(vin), '') is null;

-- Swift gris K12M: la caja lo llama "el de 750.000" en 6 ventas del 20/21-nov.
update public.vehiculos
   set costo_compra = 750000,
       notas_internas = coalesce(notas_internas, '') || E'\n\nCosto 750.000 tomado de la caja (ventas del 20 y 21-nov: "el de 750.000"). Si no es así, corregir aquí. (02-12)'
 where id = 30 and costo_compra is null;

create or replace function public.margen_por_auto() returns table (vehiculo_id bigint, auto text, costo numeric, vendido numeric,
  margen numeric, pct_recuperado numeric, stock_lista numeric, dias_en_desarme int)
language sql stable security definer set search_path to 'public' as $$
with vt as (select t.id, t.lot_id, -sum(po.amount) monto
              from finance.transactions t join finance.postings po on po.transaction_id = t.id join finance.accounts a on a.id = po.account_id
             where a.code in ('DES-I-VENTAS', 'SCD-I-VENTAS') group by t.id, t.lot_id),
tx_auto as (
  select distinct on (vt.id) vt.id, vt.monto, v_id
    from (select vt.id, vt.monto, l.vehiculo_id v_id, 1 pr from vt join finance.lots l on l.id = vt.lot_id where l.vehiculo_id is not null
          union all
          select vt.id, vt.monto, x.vehiculo_id, 2 from vt join products x on x.metadata->>'vendida_caja_tx' = vt.id::text where x.vehiculo_id is not null
          union all
          select vt.id, vt.monto, va.vehiculo_id, 3 from vt join venta_atribucion va on va.tx_id = vt.id) vt
   order by vt.id, pr),
base as (select v.id, coalesce(v.codigo, v.marca || ' ' || v.modelo) auto,
                coalesce((select sum(l.purchase_cost) from finance.lots l where l.vehiculo_id = v.id), v.costo_compra) costo,
                coalesce(v.fecha_ingreso, v.created_at::date) desde
           from vehiculos v)
select s.id, s.auto, s.costo, s.vendido, s.vendido - s.costo, round(100 * s.vendido / nullif(s.costo, 0), 1), s.stock_lista, s.dias
  from (select b.id, b.auto, b.costo,
               coalesce((select sum(ta.monto) from tx_auto ta where ta.v_id = b.id), 0) vendido,
               coalesce((select sum(x.price_sale) from products x where x.vehiculo_id = b.id and x.deleted_at is null and coalesce(x.stock, 0) > 0
                           and x.part_status not in ('vendida','no_disponible') and x.precio_estado = 'fijado'), 0) stock_lista,
               (current_date - b.desde)::int dias
          from base b) s
$$;
revoke execute on function public.margen_por_auto() from public, anon, authenticated;
grant execute on function public.margen_por_auto() to service_role;
