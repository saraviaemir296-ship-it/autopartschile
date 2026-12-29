#!/usr/bin/env bash
# Pruebas de la migración de cupones en un Postgres LOCAL y desechable (nunca producción).
# Uso: PGHOST=/ruta/socket PGPORT=5499 PGUSER=postgres bash supabase/tests/cupones/run.sh
set -euo pipefail
cd "$(dirname "$0")"
P="psql -q -At -v ON_ERROR_STOP=1"
MIG=../../migrations/20261229_cupones_descuento.sql
$P -c "drop database if exists cup_test" -c "create database cup_test" >/dev/null
$P -d cup_test -f 00_esquema_minimo.sql >/dev/null
$P -d cup_test -f "$MIG" >/dev/null
$P -d cup_test -f "$MIG" >/dev/null   # se aplica dos veces: debe ser repetible
out=$($P -d cup_test -f 10_pruebas.sql 2>&1 | grep -E "OK:|FALLA|ERROR" | sed 's/^.*NOTICE:  //')
echo "$out"
echo "$out" | grep -q -E "FALLA|ERROR" && { echo "RESULTADO: FALLA"; exit 1; }
echo "RESULTADO: $(echo "$out" | grep -c '^OK:') OK"
