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
$S -d despiece_test -f "$MIG" >/dev/null     # idempotente: correrla dos veces no cambia nada
n2=$($P -d despiece_test -c "select count(*)||'/'||sum(orden) from part_catalog")
[ "$n1" = "$n2" ] && echo "OK: migración idempotente (catálogo $n1)" || { echo "FALLA: la segunda corrida cambió el catálogo ($n1 → $n2)"; exit 1; }
$P -d despiece_test -f 10_pruebas.sql 2>&1 | grep -E "OK:|FALLA|ERROR" | sed 's/^.*NOTICE:  //'
