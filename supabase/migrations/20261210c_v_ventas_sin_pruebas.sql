-- SV-0282: la vista de ventas no debe contar pedidos de prueba como ventas.
-- Antes: v_ventas = todo pedido 'completed' + ventas manuales. Incluía pruebas de Webpay (ambiente de
-- integración, productos QA- y TBK-PRUEBA), que inflaban tableros y metas.
-- Ahora:
--   * orders.es_prueba (boolean, por defecto false): marca manual para casos dudosos que Emir confirme.
--   * v_ventas excluye: es_prueba, webpay_env = 'integration' y pedidos con algún SKU QA-% o TBK-PRUEBA%.
-- Mismas columnas y en el mismo orden; se conserva security_invoker y los permisos (create or replace).
-- Aditiva y repetible. No borra ni modifica pedidos.
-- Rollback: volver a crear la vista con la definición anterior (20261126_fase1_base_central.sql) y quitar la columna es_prueba.

alter table public.orders add column if not exists es_prueba boolean not null default false;
comment on column public.orders.es_prueba is 'true = pedido de prueba (no es venta). Lo marca Emir o una regla; v_ventas lo excluye.';

create or replace view public.v_ventas with (security_invoker = true) as
 select o.id::text as venta_id,
    'orders'::text as origen_tabla,
    o.created_at as fecha,
    o.total,
    o.source as canal,
    o.payment_method as medio_pago,
        case
            when o.delivery_method = 'home_delivery'::text then coalesce(o.carrier, 'envio'::text)
            else 'retiro'::text
        end as tipo_entrega,
    o.tracking_number as n_seguimiento,
    o.customer_id,
    o.crm_conversation_id as lead_id,
    ( select string_agg(oi.name, ' | '::text) as string_agg
           from public.order_items oi
          where oi.order_id = o.id) as repuestos
   from public.orders o
  where o.status = 'completed'::text
    and not o.es_prueba
    and coalesce(o.webpay_env, '') <> 'integration'
    and not exists (select 1 from public.order_items oi
                     where oi.order_id = o.id and (oi.sku like 'QA-%' or oi.sku like 'TBK-PRUEBA%'))
union all
 select 'manual-'::text || m.id as venta_id,
    'manual_sales'::text as origen_tabla,
    m.sale_date::timestamp with time zone as fecha,
    m.amount as total,
    coalesce(m.channel, 'no especificado'::text) as canal,
    null::text as medio_pago,
    null::text as tipo_entrega,
    null::text as n_seguimiento,
    null::bigint as customer_id,
    null::uuid as lead_id,
    m.product_description as repuestos
   from public.manual_sales m;
