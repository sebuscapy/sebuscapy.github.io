#!/bin/sh
# Uso: tests/db/run.sh  (necesita un Postgres local en /tmp/pg:54329)
set -e
cd "$(dirname "$0")/../.."
P="psql -h /tmp/pg -p 54329 -U postgres"
$P -qc "drop database if exists t" -c "create database t" >/dev/null
$P -d t -q -v ON_ERROR_STOP=1 -f tests/db/supabase_stub.sql $(ls supabase/migrations/*.sql | sed 's/^/-f /') >/dev/null
$P -d t -f tests/db/test_rules.sql
