#!/usr/bin/env bash
# Pruebas SV-0342 (compra con varios medios en un lote) en un Postgres LOCAL y desechable (nunca producción).
# Uso: PGHOST=/ruta/socket PGPORT=5499 PGUSER=postgres bash supabase/tests/caja_lote/run.sh
set -euo pipefail
cd "$(dirname "$0")"
MIG=${MIG:-../../migrations/20261221a_compra_lote_varios_medios.sql}
P="psql -q -At -v ON_ERROR_STOP=1"
$P -c "drop database if exists caja_lote" -c "create database caja_lote" >/dev/null
$P -d caja_lote -f 00_esquema_minimo.sql >/dev/null
$P -d caja_lote -f "$MIG" >/dev/null
$P -d caja_lote -f "$MIG" >/dev/null   # idempotente
$P -d caja_lote -f 10_pruebas.sql 2>&1 | grep -E "OK:|FALLA|ERROR" | sed 's/^.*NOTICE:  //' | tee /tmp/caja_lote.out
! grep -qE "FALLA|ERROR" /tmp/caja_lote.out
