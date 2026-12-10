#!/usr/bin/env bash
# Pruebas del centro de garantías en un Postgres local desechable (nunca contra producción).
# Uso: PGHOST=... PGPORT=... PGUSER=postgres bash supabase/tests/garantias/run.sh
set -euo pipefail
cd "$(dirname "$0")"
DB=gartest_$$
psql -qX -d postgres -c "create database $DB" >/dev/null
trap 'psql -qX -d postgres -c "drop database if exists $DB" >/dev/null' EXIT
psql -qX -v ON_ERROR_STOP=1 -d $DB -f stub.sql >/dev/null
PGOPTIONS="-c client_min_messages=warning" psql -qX -v ON_ERROR_STOP=1 -d $DB -f ../../migrations/20261210_garantias_postventa.sql >/dev/null
# segunda aplicación: la migración debe ser repetible
PGOPTIONS="-c client_min_messages=warning" psql -qX -v ON_ERROR_STOP=1 -d $DB -f ../../migrations/20261210_garantias_postventa.sql >/dev/null
psql -qtAX -v ON_ERROR_STOP=1 -d $DB -f tests.sql 2>&1 | sed -e "s/^psql:tests.sql:[0-9]*: //" | grep -v "^$"
