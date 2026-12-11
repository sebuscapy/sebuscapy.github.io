#!/usr/bin/env bash
# Comprueba que una copia de seguridad se puede restaurar en una base vacía.
# No imprime datos ni cantidades: los registros de GitHub Actions de este repositorio son públicos.
# Uso: PSQL="psql -h ... -U postgres -d postgres" scripts/probar-copia.sh copia.sql
set -uo pipefail
F="$1"
: "${PSQL:?Falta la variable PSQL}"

echo 'create role anon; create role authenticated; create role service_role;
create schema if not exists extensions;
create extension if not exists pgcrypto schema extensions;
create extension if not exists "uuid-ossp" schema extensions;' | $PSQL -X -q >/dev/null 2>&1
# Algunos objetos propios de Supabase no existen fuera de allí: se sigue y se comprueba el resultado.
$PSQL -X -q >/dev/null 2>&1 < "$F"

tablas=$(grep -oE '^COPY (public\.[a-z_]+|auth\.(users|identities|mfa_factors)) ' "$F" | awk '{print $2}')
fallas=0
for t in public.companies public.jobs public.admins auth.users; do
  grep -qx "$t" <<<"$tablas" || { echo "FALLA: la copia no trae la tabla $t"; fallas=1; }
done
for t in $tablas; do
  # Filas que trae el archivo para esta tabla, contra las que quedaron en la base restaurada.
  esperado=$(awk -v t="$t" 'index($0, "COPY " t " ") == 1 {d=1; next} d && $0 == "\\." {d=0} d {n++} END {print n+0}' "$F")
  real=$(echo "select count(*) from $t;" | $PSQL -X -q -tA 2>/dev/null)
  if [ "$real" = "$esperado" ]; then echo "OK    $t"; else echo "FALLA $t"; fallas=1; fi
done
reglas=$(echo "select (to_regprocedure('public.is_admin()') is not null) and (select count(*) > 0 from pg_policies where schemaname = 'public');" | $PSQL -X -q -tA 2>/dev/null)
if [ "$reglas" = "t" ]; then echo "OK    funciones y reglas de acceso"; else echo "FALLA funciones y reglas de acceso"; fallas=1; fi
exit $fallas
