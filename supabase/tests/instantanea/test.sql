\set ON_ERROR_STOP 1
create table products (id bigserial primary key, sku text, name text, condicion text, warranty text, price_sale numeric, description text, metadata jsonb, vehicle_compatibility jsonb);
create table order_items (id bigserial primary key, order_id bigint, product_id bigint, sku text, name text, quantity int, unit_price numeric, total_price numeric, metadata jsonb);
\i ../../migrations/20261210d_instantanea_pedido.sql
insert into products(sku,name,condicion,warranty,price_sale) values ('A','Motor',null,'Garantía de funcionamiento 7 días',500000),('B','ABS','nuevo',null,100);
insert into order_items(order_id,product_id,sku,name,quantity,unit_price) values (1,1,'A','Motor',1,450000),(1,null,'B','ABS',1,100);
do $$ begin
  assert (select metadata->'instantanea'->>'condicion' from order_items where sku='A') = 'no_informada', 'sin condición no supone usado';
  assert (select metadata->'instantanea'->>'garantia' from order_items where sku='A') = 'Garantía de funcionamiento 7 días', 'garantía copiada';
  assert (select metadata->'instantanea'->>'condicion' from order_items where sku='B') = 'nuevo', 'nuevo por sku';
end $$;
update products set warranty='otra', condicion='usado' where sku='A';
do $$ begin assert (select metadata->'instantanea'->>'garantia' from order_items where sku='A') = 'Garantía de funcionamiento 7 días', 'cambio posterior no altera venta'; end $$;
do $$ begin begin update order_items set metadata = jsonb_build_object('instantanea','{}'::jsonb) where sku='A'; raise exception 'no bloqueó'; exception when others then if sqlerrm not like '%no se modifica%' then raise; end if; end; end $$;
update order_items set quantity=1 where sku='A';
\echo 'INSTANTANEA OK (5 comprobaciones)'
