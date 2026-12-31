#!/usr/bin/env bash
set -euo pipefail

# Despliegue a Google Cloud Run desde el código fuente (usa Dockerfile).
#
# Variables requeridas:
#   GCP_PROJECT     ID del proyecto en Google Cloud (o configurado en gcloud)
#
# Variables opcionales:
#   GCP_REGION      Región (default: us-central1)
#   SERVICE_NAME    Nombre del servicio Cloud Run (default: juegos-familiares)
#   ACCESS_USER     Usuario para inicio de sesión JWT (default: familia)
#   ACCESS_PASSWORD Contraseña para inicio de sesión JWT (si se omite, queda abierto)
#   JWT_SECRET      Semilla secreta para firmar tokens JWT HS256
#   JWT_TTL_HOURS   Vigencia de la sesión JWT en horas (default: 168 = 7 días)
#   GCS_BUCKET      Nombre de un bucket GCS existente para persistir server/data en /mnt/data

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT_DIR"

if ! command -v gcloud >/dev/null 2>&1; then
  if [[ -x "$HOME/google-cloud-sdk/bin/gcloud" ]]; then
    export PATH="$HOME/google-cloud-sdk/bin:$PATH"
  else
    echo "Error: gcloud CLI no está instalado." >&2
    exit 1
  fi
fi

PROJECT="${GCP_PROJECT:-$(gcloud config get-value project 2>/dev/null || true)}"
if [[ -z "$PROJECT" || "$PROJECT" == "(unset)" ]]; then
  echo "Error: define GCP_PROJECT o ejecuta 'gcloud config set project TU_PROYECTO'." >&2
  exit 1
fi

REGION="${GCP_REGION:-us-central1}"
SERVICE_NAME="${SERVICE_NAME:-juegos-familiares}"
ACCESS_USER="${ACCESS_USER:-familia}"
JWT_TTL_HOURS="${JWT_TTL_HOURS:-168}"

ENV_VARS="HOST=0.0.0.0"
EXTRA_ARGS=()

if [[ -n "${ACCESS_PASSWORD:-}" ]]; then
  ENV_VARS="${ENV_VARS},ACCESS_USER=${ACCESS_USER},ACCESS_PASSWORD=${ACCESS_PASSWORD},JWT_TTL_HOURS=${JWT_TTL_HOURS}"
  if [[ -n "${JWT_SECRET:-}" ]]; then
    ENV_VARS="${ENV_VARS},JWT_SECRET=${JWT_SECRET}"
  fi
  echo "Sesión JWT: ACTIVA (usuario: ${ACCESS_USER}, vigencia: ${JWT_TTL_HOURS} h)"
else
  echo "Sesión JWT: DESACTIVADA (define ACCESS_PASSWORD para activarla)"
fi

if [[ -n "${GCS_BUCKET:-}" ]]; then
  ENV_VARS="${ENV_VARS},DATA_DIR=/mnt/data"
  EXTRA_ARGS+=(
    "--execution-environment=gen2"
    "--add-volume=name=juegos-data,type=cloud-storage,bucket=${GCS_BUCKET}"
    "--add-volume-mount=volume=juegos-data,mount-path=/mnt/data"
  )
  echo "Persistencia: Cloud Storage bucket '${GCS_BUCKET}' montado en /mnt/data"
else
  echo "Persistencia: efímera (define GCS_BUCKET para persistir diccionarios y puntajes entre reinicios)"
fi

echo "Desplegando '${SERVICE_NAME}' en proyecto '${PROJECT}' (${REGION})..."

gcloud run deploy "$SERVICE_NAME" \
  --quiet \
  --project "$PROJECT" \
  --region "$REGION" \
  --source . \
  --allow-unauthenticated \
  --max-instances=1 \
  --memory=512Mi \
  --set-env-vars="$ENV_VARS" \
  "${EXTRA_ARGS[@]}"
