#!/usr/bin/env bash
# Prueba del despiece exhaustivo en un Postgres LOCAL y desechable (nunca producción).
# Uso: PGHOST=/var/tmp PGPORT=5498 PGUSER=postgres bash supabase/tests/despiece/run.sh
set -euo pipefail
cd "$(dirname "$0")"
MIG=../../migrations/20261216_despiece_exhaustivo.sql
P="psql -q -At -v ON_ERROR_STOP=1"
S="env PGOPTIONS=-cclient_min_messages=warning $P"   # carga silenciosa (sin avisos de "ya existe")
$S -c "drop database if exists despiece_test" -c "create database despiece_test" >/dev/null
$S -d despiece_test -f 00_esquema_minimo.sql >/dev/null
$S -d despiece_test -f 01_cargar_catalogo.sql >/dev/null
$S -d despiece_test -f 02_vehiculos.sql >/dev/null
$S -d despiece_test -f "$MIG" >/dev/null
n1=$($P -d despiece_test -c "select count(*)||'/'||sum(orden) from part_catalog")
$P -d despiece_test -c "update part_catalog set activo = false where id = 7" >/dev/null   # Emir apaga una pieza después de aplicar
$S -d despiece_test -f "$MIG" >/dev/null     # idempotente: correrla dos veces no cambia nada
n2=$($P -d despiece_test -c "select count(*)||'/'||sum(orden) from part_catalog")
[ "$n1" = "$n2" ] && echo "OK: migración idempotente (catálogo $n1)" || { echo "FALLA: la segunda corrida cambió el catálogo ($n1 → $n2)"; exit 1; }
[ "$($P -d despiece_test -c "select activo from part_catalog where id = 7")" = "f" ] && echo "OK: una segunda corrida no vuelve a activar lo que Emir apagó" || { echo "FALLA: la segunda corrida reactivó la pieza 7"; exit 1; }
$P -d despiece_test -c "update part_catalog set activo = true where id = 7" >/dev/null
$P -d despiece_test -f 10_pruebas.sql 2>&1 | grep -E "OK:|FALLA|ERROR" | sed 's/^.*NOTICE:  //'

# Equipamiento y textos (20261217): se prueba sobre la base con el despiece ya aplicado, antes del rollback.
MIG2=../../migrations/20261217_equipamiento_y_textos.sql
$S -d despiece_test -f 20_equipamiento_textos.sql >/dev/null
$S -d despiece_test -f "$MIG2" >/dev/null
$S -d despiece_test -f "$MIG2" >/dev/null   # idempotente
$P -d despiece_test -f 21_equipamiento_pruebas.sql 2>&1 | grep -E "OK:|FALLA|ERROR" | sed 's/^.*NOTICE:  //'
RB2=../../rollback/20261217_equipamiento_y_textos_rollback.sql
$S -d despiece_test -f "$RB2" >/dev/null || { echo "FALLA: el rollback de equipamiento no corre"; exit 1; }
[ "$($P -d despiece_test -c "select count(*) from pg_proc where proname = 'vehiculo_equipamiento'")" = "0" ] && [ "$($P -d despiece_test -c "select warranty from products where sku = 'W-1'")" = "Sin garantía posventa (pieza eléctrica/electrónica). Venía funcionando en el vehículo y se prueba antes de la entrega." ] && [ "$($P -d despiece_test -c "select warranty from products where sku = 'W-2'")" = "Sin garantía posventa (eléctrico). Se prueba antes de la entrega." ] && [ "$($P -d despiece_test -c "select count(*) from products where metadata ? 'warranty_previa'")" = "0" ] && echo "OK: el rollback de equipamiento y textos deja todo como estaba" || { echo "FALLA: el rollback de equipamiento dejó restos"; exit 1; }
$S -d despiece_test -f "$MIG2" >/dev/null

# Rollback: debe dejar funcionando las funciones de antes (antes rompía generar/aplicar).
RB=../../rollback/20261216_despiece_exhaustivo_rollback.sql
$S -d despiece_test -f "$RB" >/dev/null || { echo "FALLA: el rollback no corre"; exit 1; }
n=$($P -d despiece_test -c "select count(*) from generar_despiece(21)") && [ "$n" -gt 0 ] && echo "OK: tras el rollback generar_despiece (versión anterior) funciona ($n filas)" || { echo "FALLA: generar_despiece no funciona tras el rollback"; exit 1; }
$P -d despiece_test -c "select * from aplicar_despiece(21)" >/dev/null && echo "OK: tras el rollback aplicar_despiece funciona" || { echo "FALLA: aplicar_despiece no funciona tras el rollback"; exit 1; }
[ "$($P -d despiece_test -c "select count(*) from pg_trigger where tgname = 'products_candado_existencia'")" = "0" ] && [ "$($P -d despiece_test -c "select solo_si::text from part_catalog where id = 61")" = '{"tiene": "at"}' ] && echo "OK: tras el rollback no queda el candado y la regla del TCM vuelve a la original" || { echo "FALLA: el rollback dejó restos"; exit 1; }
