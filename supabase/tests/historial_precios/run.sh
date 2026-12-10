#!/usr/bin/env bash
# Pruebas del historial de precios (SV-0015) en un Postgres LOCAL y desechable (nunca producción).
# Uso: PGHOST=/ruta/socket PGPORT=5499 PGUSER=postgres bash supabase/tests/historial_precios/run.sh
set -euo pipefail
cd "$(dirname "$0")"
MIG=../../migrations/20261210d_historial_precios.sql
RB=../../rollback/20261210d_historial_precios_rollback.sql
P="psql -q -At -v ON_ERROR_STOP=1"
$P -c "drop database if exists hist_precios" -c "create database hist_precios" >/dev/null
$P -d hist_precios -f 00_esquema_minimo.sql >/dev/null
$P -d hist_precios -f "$MIG" >/dev/null
$P -d hist_precios -f "$MIG" >/dev/null   # idempotente
$P -d hist_precios -f 10_casos.sql 2>&1 | grep -E "OK:|FALLA|ERROR" | sed 's/^.*NOTICE:  //'
$P -d hist_precios -f "$RB" >/dev/null
$P -d hist_precios -c "update products set price_sale = 1 where id = 1" >/dev/null
echo "$($P -d hist_precios -c "select case when count(*) = 0 then 'OK: rollback quita el trigger y conserva '||(select count(*) from price_history)||' filas' else 'FALLA: el trigger sigue activo tras el rollback' end from price_history where price = 1")"
