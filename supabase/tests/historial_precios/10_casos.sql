-- Casos de SV-0015. Cada línea imprime OK o FALLA.
create or replace function pg_temp.chk(ok boolean, msg text) returns void language plpgsql as
  $$ begin raise notice '%', case when ok then 'OK: ' else 'FALLA: ' end || msg; end $$;

-- 1. Subida de 20%: una fila, sin alerta.
update products set price_sale = 120000 where id = 1;
select pg_temp.chk((select count(*) = 1 and bool_and(price_prev = 100000 and price = 120000 and pct_change = 20.0 and not alerta) from price_history where product_id = 1), 'subida 20% registrada sin alerta');
select pg_temp.chk((select price_sale = 120000 from products where id = 1), 'el trigger no toca el precio');
select pg_temp.chk((select count(*) = 0 from avisos), 'sin aviso bajo 30%');

-- 2. Bajada de 58%: fila con alerta y un aviso.
update products set price_sale = 50000 where id = 1;
select pg_temp.chk((select alerta and pct_change = -58.3 from price_history where product_id = 1 order by id desc limit 1), 'bajada 58% marcada como alerta');
select pg_temp.chk((select count(*) = 1 and bool_and(dedupe_key = 'precio-1-50000' and texto like 'CAJA-SX4%') from avisos), 'aviso encolado con dedupe_key');

-- 3. Error de tipeo 49.990 -> 4.999 con usuario del panel: guarda quién.
set request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}';
update products set price_sale = 4999 where id = 2;
reset request.jwt.claims;
select pg_temp.chk((select changed_by = '11111111-1111-1111-1111-111111111111' and changed_role = 'authenticated' and alerta from price_history where product_id = 2 order by id desc limit 1), 'guarda usuario y rol del panel');

-- 4. Mismo precio u otra columna: nada.
update products set price_sale = 4999 where id = 2;
update products set stock = 0 where id = 2;
select pg_temp.chk((select count(*) = 1 from price_history where product_id = 2), 'sin fila si el precio no cambia');

-- 5. Pieza nueva con precio: fila inicial sin precio anterior. Sin precio: nada.
insert into products(id, sku, name, price_sale) values (4, 'NUEVA', 'Pieza nueva', 75990);
insert into products(id, sku, name) values (5, 'NUEVA-SIN', 'Pieza nueva sin precio');
select pg_temp.chk((select count(*) = 1 and bool_and(price_prev is null and pct_change is null and not alerta) from price_history where product_id = 4), 'alta con precio registrada');
select pg_temp.chk((select count(*) = 0 from price_history where product_id = 5), 'alta sin precio no registra');

-- 6. Precio fijado por primera vez (antes nulo): fila sin alerta.
update products set price_sale = 30000 where id = 3;
select pg_temp.chk((select count(*) = 1 and bool_and(price_prev is null and not alerta) from price_history where product_id = 3), 'primer precio de pieza sin precio');

-- 7. Proceso rotulado.
begin; select set_config('app.price_source', 'carga-masiva', true); update products set price_sale = 33000 where id = 3; commit;
select pg_temp.chk((select changed_role = 'carga-masiva' from price_history where product_id = 3 order by id desc limit 1), 'rotulo app.price_source');

-- 8. Si avisos falla, el historial queda y el precio cambia igual.
alter table avisos rename to avisos_x;
update products set price_sale = 99000 where id = 4;
alter table avisos_x rename to avisos;
select pg_temp.chk((select price_sale = 99000 from products where id = 4), 'precio cambia aunque falle el aviso');
select pg_temp.chk((select alerta from price_history where product_id = 4 order by id desc limit 1), 'historial queda aunque falle el aviso');

-- 9. Si price_history falla, el precio cambia igual.
alter table price_history rename to price_history_x;
update products set price_sale = 110000 where id = 4;
alter table price_history_x rename to price_history;
select pg_temp.chk((select price_sale = 110000 from products where id = 4), 'precio cambia aunque falle el historial');

-- 10. La función no se puede llamar como RPC.
select pg_temp.chk(not has_function_privilege('anon', 'public.products_price_history_log()', 'execute') and not has_function_privilege('authenticated', 'public.products_price_history_log()', 'execute'), 'anon y authenticated sin EXECUTE');
