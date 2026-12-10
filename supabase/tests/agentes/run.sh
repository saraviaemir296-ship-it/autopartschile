#!/usr/bin/env bash
# Pruebas del guardián de identidad de agentes en Postgres local desechable (nunca producción).
set -euo pipefail
cd "$(dirname "$0")"
DB=agtest_$$
psql -qX -d postgres -c "create database $DB" >/dev/null
trap 'psql -qX -d postgres -c "drop database if exists $DB" >/dev/null' EXIT
PGOPTIONS="-c client_min_messages=warning" psql -qX -v ON_ERROR_STOP=1 -d $DB -f ../garantias/stub.sql >/dev/null
psql -qtAX -v ON_ERROR_STOP=1 -d $DB -f tests.sql 2>&1 | sed -E "s/^psql:[^:]+:[0-9]+: //" | grep -v "^$" | grep -v "does not exist, skipping"
# Concurrencia: dos administradores aprueban al mismo tiempo dos ventas distintas que apuntan a la misma ficha (id 14).
A="set role authenticated; set request.jwt.claim.sub='11111111-1111-1111-1111-111111111111'; set test.espera='1';"
psql -qtAX -d $DB -c "$A update agente_tareas set estado_aprobacion='aprobada' where id=8" >/tmp/ag_c1_$$ 2>&1 &
psql -qtAX -d $DB -c "$A update agente_tareas set estado_aprobacion='aprobada' where id=9" >/tmp/ag_c2_$$ 2>&1 &
wait
S=$(psql -qtAX -d $DB -c "select stock from products where id=14")
E=$(psql -qtAX -d $DB -c "select count(*) from agente_tareas where id in (8,9) and estado_aprobacion='ejecutada'")
[ "$S" = "0" ] && [ "$E" = "1" ] && echo "OK  concurrencia: dos ventas distintas aprobadas a la vez sobre la misma pieza única → una se ejecuta y la otra se detiene (stock 0, $E ejecutada)" || { echo "FALLÓ concurrencia stock=$S ejecutadas=$E"; exit 1; }
# Concurrencia en la misma venta: dos tareas de la misma venta aprobadas a la vez → solo una se ejecuta.
psql -qtAX -d $DB -c "insert into agente_tareas(id,accion,entidad_tipo,entidad_id,estado_aprobacion,entrada,salida) values
 (30,'marcar_vendida','finance_tx','600','pendiente','{\"descripcion\":\"X\"}','{\"product_ids\":[],\"candidatos\":[]}'),
 (31,'marcar_vendida','finance_tx','600','pendiente','{\"descripcion\":\"X\"}','{\"product_ids\":[],\"candidatos\":[]}')" >/dev/null
psql -qtAX -d $DB -c "$A update agente_tareas set estado_aprobacion='aprobada' where id=30" >/dev/null 2>&1 &
psql -qtAX -d $DB -c "$A update agente_tareas set estado_aprobacion='aprobada' where id=31" >/dev/null 2>&1 &
wait
N=$(psql -qtAX -d $DB -c "select count(*) from agente_tareas where entidad_id='600' and estado_aprobacion='ejecutada'")
[ "$N" = "1" ] && echo "OK  concurrencia: la misma venta aprobada dos veces en paralelo se ejecuta una sola vez" || { echo "FALLÓ misma venta: $N"; exit 1; }
# Límite reconocido: el dueño de la base puede saltarse el disparador.
psql -qtAX -d $DB -c "set session_replication_role = replica; update agente_tareas set aprobado_por='33333333-3333-3333-3333-333333333333' where id=2; set session_replication_role = origin" >/dev/null
L=$(psql -qtAX -d $DB -c "select aprobado_por from agente_tareas where id=2")
[ "$L" = "33333333-3333-3333-3333-333333333333" ] && echo "LÍMITE CONFIRMADO  un superusuario con session_replication_role=replica sí puede reescribir la autoría: la defensa contra eso es no dar ese acceso a agentes"
rm -f /tmp/ag_c1_$$ /tmp/ag_c2_$$
echo "PRUEBAS DE AGENTES OK"
