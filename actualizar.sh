#!/usr/bin/env bash
# Publica la versión actual del código en el servidor (Docker) y, con ello, en Tailscale.
#
#   ./actualizar.sh            # usa el código tal como está en esta carpeta
#   ./actualizar.sh --pull     # primero descarga lo último de GitHub (git pull)
#
# Tailscale Funnel (https://fallas.tail70e948.ts.net) apunta a 127.0.0.1:4010, el puerto del
# contenedor "app": en cuanto el contenedor nuevo arranca, la actualización ya está en línea.
#
# Pasos: respaldo → construir la imagen nueva (la versión actual sigue atendiendo) →
# reemplazar el contenedor → comprobar salud local y por Tailscale. Si la versión nueva no
# arranca bien, vuelve sola a la anterior.
set -euo pipefail
cd "$(dirname "$0")"

URL_TAILSCALE="${URL_TAILSCALE:-https://fallas.tail70e948.ts.net}"
URL_LOCAL="http://127.0.0.1:4010"
ESPERA_MAX=120   # segundos para que el contenedor nuevo quede "healthy"

paso() { printf '\n\033[1;34m▶ %s\033[0m\n' "$*"; }
ok() { printf '\033[1;32m✔ %s\033[0m\n' "$*"; }
falla() { printf '\033[1;31m✘ %s\033[0m\n' "$*" >&2; }

esperar_salud() {
  local id estado
  for _ in $(seq 1 "$ESPERA_MAX"); do
    id="$(docker compose ps -q app)"
    estado="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$id" 2>/dev/null || true)"
    [[ "$estado" == "healthy" ]] && return 0
    [[ "$estado" == "unhealthy" || "$estado" == "exited" ]] && return 1
    sleep 1
  done
  return 1
}

if [[ "${1:-}" == "--pull" ]]; then
  paso "Descargando la última versión (git pull)"
  git pull --ff-only
fi

paso "Versión a publicar"
git log -1 --format='%h  %s  (%cr)'
if [[ -n "$(git status --porcelain -- backend/src backend/package.json frontend-angular/src Dockerfile)" ]]; then
  echo "Aviso: hay cambios sin commit; se publican tal como están en esta carpeta."
fi

ID_ACTUAL="$(docker compose ps -q app || true)"
if [[ -n "$ID_ACTUAL" ]]; then
  IMAGEN="$(docker inspect --format '{{.Config.Image}}' "$ID_ACTUAL")"
  IMAGEN="${IMAGEN%%:*}"

  paso "Respaldo de la base y las fotos antes de actualizar"
  RESPALDO="$(docker compose exec -T app node --no-warnings src/respaldo.js | sed -n 's/^Respaldo creado en //p')"
  mkdir -p respaldos
  docker compose cp "app:$RESPALDO" "respaldos/" >/dev/null
  ok "Respaldo en el volumen ($RESPALDO) y copia en ./respaldos/$(basename "$RESPALDO")"

  # Guarda la imagen en uso para poder volver atrás.
  docker tag "$IMAGEN:latest" "$IMAGEN:anterior"
fi

paso "Construyendo la versión nueva (la actual sigue en línea mientras tanto)"
docker compose build app

paso "Reemplazando el contenedor"
docker compose up -d --no-deps app

paso "Esperando a que la versión nueva responda"
if ! esperar_salud; then
  falla "La versión nueva no arrancó bien. Últimos registros:"
  docker compose logs --tail 40 app || true
  if [[ -n "${IMAGEN:-}" ]]; then
    paso "Volviendo a la versión anterior"
    docker tag "$IMAGEN:anterior" "$IMAGEN:latest"
    docker compose up -d --no-deps --no-build app
    esperar_salud && ok "Se restauró la versión anterior; el sistema sigue funcionando." \
      || falla "Tampoco arrancó la versión anterior: revisa 'docker compose logs app'."
  fi
  exit 1
fi
curl -fsS "$URL_LOCAL/api/salud" >/dev/null && ok "Responde en $URL_LOCAL"

if curl -fsS --max-time 15 "$URL_TAILSCALE/api/salud" >/dev/null; then
  ok "Responde por Tailscale en $URL_TAILSCALE"
else
  falla "No responde por Tailscale. Revisa 'tailscale funnel status' (debe apuntar a $URL_LOCAL)."
  exit 1
fi

docker image prune -f >/dev/null || true
printf '\n\033[1;32mActualización publicada.\033[0m Pide a los usuarios recargar la página (F5).\n'
