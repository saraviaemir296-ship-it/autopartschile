#!/usr/bin/env bash
# Pruebas del centro de garantías en un Postgres local desechable (nunca contra producción).
# Uso: PGHOST=... PGPORT=... PGUSER=postgres bash supabase/tests/garantias/run.sh
set -euo pipefail
cd "$(dirname "$0")"
DB=gartest_$$
psql -qX -d postgres -c "create database $DB" >/dev/null
trap 'psql -qX -d postgres -c "drop database if exists $DB" >/dev/null' EXIT
psql -qX -v ON_ERROR_STOP=1 -d $DB -f stub.sql >/dev/null
for vez in 1 2; do  # segunda aplicación: las migraciones deben ser repetibles
  for m in 20261210_garantias_postventa.sql 20261210b_garantias_proteccion.sql; do
    PGOPTIONS="-c client_min_messages=warning" psql -qX -v ON_ERROR_STOP=1 -d $DB -f ../../migrations/$m >/dev/null
  done
done
psql -qtAX -v ON_ERROR_STOP=1 -d $DB -f tests.sql 2>&1 | sed -E "s/^psql:[^:]+:[0-9]+: //" | grep -v "^$"
