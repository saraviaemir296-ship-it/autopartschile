#!/usr/bin/env bash
# Pruebas del guardián de identidad de agentes en Postgres local desechable.
set -euo pipefail
cd "$(dirname "$0")"
DB=agtest_$$
psql -qX -d postgres -c "create database $DB" >/dev/null
trap 'psql -qX -d postgres -c "drop database if exists $DB" >/dev/null' EXIT
PGOPTIONS="-c client_min_messages=warning" psql -qX -v ON_ERROR_STOP=1 -d $DB -f ../garantias/stub.sql >/dev/null
psql -qtAX -v ON_ERROR_STOP=1 -d $DB -f tests.sql 2>&1 | sed -e "s/^psql:tests.sql:[0-9]*: //" | grep -v "^$"
