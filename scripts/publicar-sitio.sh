#!/usr/bin/env bash
# Sube dist/ al repositorio público, que solo tiene las páginas ya armadas (sin código ni historial).
# Uso: SITIO_REPO=org/repo [SITIO_REMOTO=url] scripts/publicar-sitio.sh carpeta-dist
# Cada publicación reemplaza a la anterior: un solo commit, sin nombres de personas.
set -euo pipefail
DIST=$(cd "$1" && pwd)
REMOTO=${SITIO_REMOTO:-git@github.com:$SITIO_REPO.git}
# Freno: nunca escribir sobre el propio repositorio del código.
if [ "${GITHUB_REPOSITORY:-}" = "$SITIO_REPO" ]; then echo "::error::El destino es este mismo repositorio; no se publica."; exit 1; fi
test -s "$DIST/index.html" && test -s "$DIST/sitemap.xml"
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
git init -q -b main "$T"; cd "$T"
git remote add origin "$REMOTO"
VIEJO=$(git ls-remote origin refs/heads/main | cut -f1)
if [ -n "$VIEJO" ]; then
  git fetch -q --depth 1 origin main
  # Otro freno: si el destino tiene código o automatizaciones, no es el repositorio de las páginas.
  if [ -n "$(git ls-tree --name-only FETCH_HEAD package.json .github src supabase)" ]; then echo "::error::El destino tiene código; no se publica."; exit 1; fi
fi
cp -a "$DIST"/. .
git add -A
if [ -n "$VIEJO" ] && [ "$(git write-tree)" = "$(git rev-parse 'FETCH_HEAD^{tree}')" ]; then echo "Sin cambios."; exit 0; fi
git -c user.name='Se Busca PY' -c user.email='sebuscapy@users.noreply.github.com' commit -q -m 'Sitio'
git push -q --force-with-lease=refs/heads/main:"$VIEJO" origin main
echo "Publicado."
