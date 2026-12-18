#!/usr/bin/env bash
# Prueba de 20261210c_v_ventas_sin_pruebas.sql en un Postgres LOCAL y desechable (nunca producción).
# Uso: PGHOST=/ruta/socket PGPORT=5499 PGUSER=postgres bash supabase/tests/v_ventas/run.sh
set -euo pipefail
cd "$(dirname "$0")"
MIG=../../migrations/20261210c_v_ventas_sin_pruebas.sql
P="psql -q -At -v ON_ERROR_STOP=1"
export PGOPTIONS="-c client_min_messages=warning"
$P -c "drop database if exists vventas" -c "create database vventas" >/dev/null
$P -d vventas <<'SQL' >/dev/null
create table orders (id bigint primary key, status text, total numeric, created_at timestamptz default now(), source text, payment_method text,
  delivery_method text, carrier text, tracking_number text, customer_id bigint, crm_conversation_id uuid, webpay_env text);
create table order_items (id serial, order_id bigint, sku text, name text);
create table manual_sales (id serial, sale_date date, amount numeric, channel text, product_description text);
-- Vista anterior (igual a producción al 10-dic): cuenta todo pedido completed.
create view v_ventas with (security_invoker = true) as
 select o.id::text as venta_id, 'orders'::text as origen_tabla, o.created_at as fecha, o.total, o.source as canal, o.payment_method as medio_pago,
   case when o.delivery_method = 'home_delivery' then coalesce(o.carrier,'envio') else 'retiro' end as tipo_entrega,
   o.tracking_number as n_seguimiento, o.customer_id, o.crm_conversation_id as lead_id,
   (select string_agg(oi.name,' | ') from order_items oi where oi.order_id=o.id) as repuestos
 from orders o where o.status='completed'
 union all
 select 'manual-'||m.id, 'manual_sales', m.sale_date::timestamptz, m.amount, coalesce(m.channel,'no especificado'), null, null, null, null::bigint, null::uuid, m.product_description from manual_sales m;
insert into orders(id,status,total,payment_method,webpay_env) values
 (1,'completed',60000,'webpay','production'),     -- venta real
 (2,'completed',1000,'webpay','integration'),     -- prueba por ambiente
 (3,'completed',50,'webpay','production'),        -- prueba por SKU TBK-PRUEBA
 (4,'completed',8990,'webpay','production'),      -- prueba por SKU QA-
 (5,'completed',29990,'webpay',null),             -- dudoso: se cuenta hasta que se marque
 (6,'pending',90000,'mercadopago',null),          -- no completado: nunca cuenta
 (7,'completed',45000,'webpay','production');     -- se marcará es_prueba después
insert into order_items(order_id,sku,name) values (1,'CEL-1','Pieza'),(2,'QA-WEBPAY-001','QA'),(3,'TBK-PRUEBA-50','Prueba'),(4,'QA-X','QA'),(4,'REAL-1','Real'),(5,'GRANOM-001','Bobinas'),(6,'X','X'),(7,'Y','Y');
insert into manual_sales(sale_date,amount) values ('2026-11-16',370000);
grant select on v_ventas to public;
SQL
antes=$($P -d vventas -c "select count(*)||'/'||sum(total) from v_ventas")
$P -d vventas -f "$MIG" >/dev/null
$P -d vventas -f "$MIG" >/dev/null   # repetible
fallas=0
chk(){ if [ "$2" = "$3" ]; then echo "OK: $1"; else echo "FALLA: $1 (esperado $3, obtenido $2)"; fallas=$((fallas+1)); fi; }
chk "antes la vista contaba 7 filas (6 pedidos completed + 1 manual) por 515.030" "$antes" "7/515030"
chk "después cuenta venta real + dudoso + pedido 7 + manual" "$($P -d vventas -c "select string_agg(venta_id, ',' order by venta_id) from v_ventas")" "1,5,7,manual-1"
$P -d vventas -c "update orders set es_prueba=true where id=7"
chk "marcar es_prueba lo saca de la vista" "$($P -d vventas -c "select count(*) from v_ventas where venta_id='7'")" "0"
chk "las columnas no cambian" "$($P -d vventas -c "select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns where table_name='v_ventas'")" "venta_id,origen_tabla,fecha,total,canal,medio_pago,tipo_entrega,n_seguimiento,customer_id,lead_id,repuestos"
chk "se conserva security_invoker" "$($P -d vventas -c "select reloptions::text from pg_class where relname='v_ventas'")" "{security_invoker=true}"
chk "se conservan los permisos" "$($P -d vventas -c "select count(*) from information_schema.role_table_grants where table_name='v_ventas' and grantee='PUBLIC'")" "1"
chk "no se borró ningún pedido" "$($P -d vventas -c "select count(*) from orders")" "7"
echo "$([ $fallas -eq 0 ] && echo 'Todo OK' || echo "$fallas falla(s)")"
exit $fallas
