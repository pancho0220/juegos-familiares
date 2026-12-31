#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT_DIR"

if [[ ! -f "client/dist/index.html" || ! -f "server/dist/server/src/index.js" ]]; then
  echo "Error: faltan archivos compilados (client/dist o server/dist)."
  echo "Ejecuta primero: npm run build"
  exit 1
fi

mkdir -p logs

echo "[$(date -Iseconds)] Iniciando Juegos de Fin de Año 2027 en http://127.0.0.1:${PORT:-4027}" | tee -a logs/server.log

if command -v caffeinate >/dev/null 2>&1; then
  exec caffeinate -di node server/dist/server/src/index.js 2>&1 | tee -a logs/server.log
else
  exec node server/dist/server/src/index.js 2>&1 | tee -a logs/server.log
fi
