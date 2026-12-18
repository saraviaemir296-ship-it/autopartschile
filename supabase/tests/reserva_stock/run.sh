#!/usr/bin/env bash
# Pruebas de la reserva central provisional en un Postgres LOCAL y desechable (nunca producción).
# Uso: PGHOST=/ruta/socket PGPORT=5499 PGUSER=postgres bash supabase/tests/reserva_stock/run.sh
set -euo pipefail
cd "$(dirname "$0")"
MIG=../../migrations/20261210b_reserva_stock_provisional.sql
P="psql -q -At -v ON_ERROR_STOP=1"
nueva(){ $P -c "drop database if exists $1" -c "create database $1" >/dev/null; $P -d "$1" -f 00_esquema_minimo.sql >/dev/null; $P -d "$1" -f "$MIG" >/dev/null; $P -d "$1" -f "$MIG" >/dev/null; }
nueva res_sec
$P -d res_sec -f 10_secuencial.sql 2>&1 | grep -E "OK:|FALLA|ERROR" | sed 's/^.*NOTICE:  //'
nueva res_conc
$P -d res_conc -c "insert into products(id,sku,stock) values (10,'A',1),(11,'B',1),(12,'C',1),(20,'CAJA',1),(21,'MOTOR',1);
insert into orders(id) select g from generate_series(1,200) g;
insert into order_items(order_id,product_id,sku,quantity) select g,1,'AIRBAG',1 from generate_series(1,30) g;
insert into order_items(order_id,product_id,sku,quantity) select g, case when g%2=0 then 10 else 11 end,'x',1 from generate_series(31,60) g;
insert into order_items(order_id,product_id,sku,quantity) select g, case when g%2=0 then 11 else 10 end,'x',1 from generate_series(31,60) g;
insert into order_items(order_id,product_id,sku,quantity) select g,12,'C',1 from generate_series(61,80) g;
insert into order_items(order_id,product_id,sku,quantity) select g,21,'MOTOR',1 from generate_series(81,90) g;"
r(){ sort | uniq -c | tr '\n' ' '; echo; }
echo -n "C1 30 clientes reservan la misma pieza (esperado 1 true): "; seq 1 30 | xargs -P 30 -I{} $P -d res_conc -c "select reservar_stock_pedido({},'webpay',10)->>'ok'" 2>&1 | r
echo -n "C3 pedidos de 2 piezas con orden cruzado (esperado 1 true, 0 ERROR): "; seq 31 60 | xargs -P 30 -I{} $P -d res_conc -c "select reservar_stock_pedido({},'mercadopago',15)->>'ok'" 2>&1 | r
echo -n "C4 20 pagos aprobados simultáneos (esperado 1 ok): "; seq 61 80 | xargs -P 20 -I{} $P -d res_conc -c "select coalesce(descontar_stock_pedido({})->>'motivo','ok')" 2>&1 | r
echo -n "C2 10 trabajadores venden la misma pieza (esperado 1 true): "; seq 1 10 | xargs -P 10 -I{} $P -d res_conc -c "select reservar_manual(20,1,'presencial',60,'t{}','meson')->>'ok'" 2>&1 | r
echo -n "C5 5 trabajadores + 10 checkouts (esperado 1 true en total): "
( for i in 1 2 3 4 5; do $P -d res_conc -c "select 'manual:'||(reservar_manual(21,1,'presencial',60,'t','x')->>'ok')" & done
  for o in $(seq 81 90); do $P -d res_conc -c "select 'online:'||(reservar_stock_pedido($o,'webpay',10)->>'ok')" & done; wait ) 2>&1 | r
$P -d res_conc -c "select 'piezas sobre-reservadas (esperado 0): '||count(*) from (select product_id from stock_reservations where estado in ('activa','en_revision') group by product_id having sum(cantidad)>1) x"
$P -d res_conc -c "select 'stock minimo (esperado >=0): '||min(stock) from products"
