#!/usr/bin/env bash
# Prueba de la instantánea contractual en Postgres local desechable.
set -euo pipefail
cd "$(dirname "$0")"
DB=insttest_$$
psql -qX -d postgres -c "create database $DB" >/dev/null
trap 'psql -qX -d postgres -c "drop database if exists $DB" >/dev/null' EXIT
PGOPTIONS="-c client_min_messages=warning" psql -qX -v ON_ERROR_STOP=1 -d $DB -f test.sql
