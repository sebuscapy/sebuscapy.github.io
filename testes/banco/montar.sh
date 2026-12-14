#!/usr/bin/env bash
# Monta do zero a base «teste»: imitação mínima do Supabase + todas as migrações de supabase/migrations.
# Precisa de um Postgres de teste (nunca a base real): PGHOST, PGPORT e PGPASSWORD no ambiente.
set -uo pipefail
D=$(cd "$(dirname "$0")" && pwd); R=$(cd "$D/../.." && pwd)
P="psql -X -q -v ON_ERROR_STOP=1"
$P -U postgres -d postgres -c "drop database if exists teste" -c "create database teste" >/dev/null 2>&1
$P -U postgres -d teste -f "$D/imitacao-supabase.sql" >/dev/null || { echo "FALHA ao montar a imitação do Supabase"; exit 1; }
$P -U postgres -d teste -c "grant create on database teste to owner" >/dev/null
falhas=0
for f in "$R"/supabase/migrations/*.sql; do
  # pg_cron, pg_net e o cofre existem só no Supabase: a imitação traz versões falsas e as extensões são puladas.
  out=$(grep -viE '^\s*create extension' "$f" | $P -U owner -d teste 2>&1) || { echo "FALHA $(basename "$f"): $(echo "$out" | grep -i error | head -2)"; falhas=1; }
done
[ $falhas = 0 ] && echo "Base de teste montada com $(ls "$R"/supabase/migrations/*.sql | wc -l) migrações"
exit $falhas
