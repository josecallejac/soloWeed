#!/usr/bin/env bash

# Entrada de alertas de precio: soporta refresco diario completo con backup verificado
# o modo frecuente de despacho/reintentos (--deliver-only) con lock propio.
set -Eeuo pipefail
IFS=$'\n\t'

export PATH="/home/jose/.local/bin:/home/jose/.hermes/node/bin:$PATH"

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd -- "$SCRIPT_DIR/../.." && pwd)"
ENV_FILE="${DEPLOY_ENV_FILE:-$PROJECT_DIR/.env}"
NOTIFIER="$SCRIPT_DIR/notify-telegram.sh"
RUN_DIR="${PRICE_ALERT_RUN_DIR:-$PROJECT_DIR/reports/price-alert-runs}"
CATALOG_LOCK_FILE="${PRICE_ALERT_LOCK_FILE:-${TMPDIR:-/tmp}/soloweed-catalog-weekly.lock}"
DISPATCH_LOCK_FILE="${PRICE_ALERT_DISPATCH_LOCK_FILE:-${TMPDIR:-/tmp}/soloweed-price-alerts-dispatch.lock}"
BACKUP_DIR="${SOLOWEED_BACKUP_DIR:-/mnt/ollama_models/backups/soloweed}"
MAX_BACKUP_AGE_HOURS="${PRICE_ALERT_MAX_BACKUP_AGE_HOURS:-36}"
PRICE_ALERT_LIMIT="${PRICE_ALERT_REFRESH_LIMIT:-0}"
PRICE_ALERT_STORES="${PRICE_ALERT_REFRESH_STORES:-}"
PRICE_ALERT_STALE_HOURS="${PRICE_ALERT_REFRESH_STALE_HOURS:-0}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"

DELIVER_ONLY=0
for arg in "$@"; do
  if [[ "$arg" == "--deliver-only" ]]; then
    DELIVER_ONLY=1
  fi
done
if [[ "${PRICE_ALERT_DELIVER_ONLY:-0}" == "1" ]]; then
  DELIVER_ONLY=1
fi

die() {
  printf 'ERROR: %s\n' "$1" >&2
  exit 1
}

if [[ "$ENV_FILE" != /* ]]; then ENV_FILE="$PROJECT_DIR/$ENV_FILE"; fi
[[ -f "$ENV_FILE" ]] || die "No existe el entorno: $ENV_FILE"
command -v node >/dev/null 2>&1 || die "node no esta instalado"
command -v npm >/dev/null 2>&1 || die "npm no esta instalado"
command -v flock >/dev/null 2>&1 || die "flock no esta instalado"
command -v sha256sum >/dev/null 2>&1 || die "sha256sum no esta instalado"

TSX_BIN="$PROJECT_DIR/node_modules/.bin/tsx"
[[ -x "$TSX_BIN" ]] || die "Falta $TSX_BIN; instala dependencias en el host antes de ejecutar alertas"

set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a

RUN_DIR="${PRICE_ALERT_RUN_DIR:-$RUN_DIR}"
BACKUP_DIR="${SOLOWEED_BACKUP_DIR:-$BACKUP_DIR}"
MAX_BACKUP_AGE_HOURS="${PRICE_ALERT_MAX_BACKUP_AGE_HOURS:-$MAX_BACKUP_AGE_HOURS}"
PRICE_ALERT_LIMIT="${PRICE_ALERT_REFRESH_LIMIT:-$PRICE_ALERT_LIMIT}"
PRICE_ALERT_STORES="${PRICE_ALERT_REFRESH_STORES:-$PRICE_ALERT_STORES}"
PRICE_ALERT_STALE_HOURS="${PRICE_ALERT_REFRESH_STALE_HOURS:-$PRICE_ALERT_STALE_HOURS}"

[[ -n "${DATABASE_URL:-}" ]] || die "DATABASE_URL no esta definida en $ENV_FILE"
[[ -n "${WEB_PUSH_VAPID_PUBLIC_KEY:-}" && -n "${WEB_PUSH_VAPID_PRIVATE_KEY:-}" && -n "${WEB_PUSH_VAPID_SUBJECT:-}" ]] || die "Faltan WEB_PUSH_VAPID_* para ejecutar alertas"
[[ -n "${PUSH_SUBSCRIPTION_ENCRYPTION_KEY:-}" ]] || die "Falta PUSH_SUBSCRIPTION_ENCRYPTION_KEY para ejecutar alertas"
[[ "$MAX_BACKUP_AGE_HOURS" =~ ^[1-9][0-9]*$ ]] || die "PRICE_ALERT_MAX_BACKUP_AGE_HOURS debe ser un entero positivo"

# Cuando el .env se comparte con Docker, Prisma se ejecuta desde el host y
# debe alcanzar la direccion y puerto publicados, no el DNS interno `db`.
DB_HOST_PORT="${POSTGRES_HOST_PORT:-5435}"
DB_HOST_ADDR="${POSTGRES_BIND_ADDRESS:-127.0.0.1}"
if [[ "$DB_HOST_ADDR" == "0.0.0.0" || "$DB_HOST_ADDR" == "::" ]]; then
  DB_HOST_ADDR="127.0.0.1"
fi
HOST_DATABASE_URL="${DATABASE_URL/db:5432/${DB_HOST_ADDR}:${DB_HOST_PORT}}"
export DATABASE_URL="$HOST_DATABASE_URL"

mkdir -p -- "$RUN_DIR"

if (( DELIVER_ONLY )); then
  DAY_STAMP="$(date -u +%Y%m%d)"
  LOG_FILE="$RUN_DIR/price-alerts-retry-$DAY_STAMP.log"
  mkdir -p -- "$(dirname -- "$DISPATCH_LOCK_FILE")"
  exec 9>"$DISPATCH_LOCK_FILE"
  flock -n 9 || {
    printf 'Despacho de alertas en ejecucion; se omite tick concurrente.\n'
    exit 0
  }

  exec > >(tee -a "$LOG_FILE") 2>&1
  printf 'SoloWeed despacho de outbox: %s\n' "$STAMP"

  set +e
  (cd "$PROJECT_DIR" && npm run price-alerts:run -- --deliver-only)
  status=$?
  set -e

  find "$RUN_DIR" -maxdepth 1 -type f -name 'price-alerts-retry-*.log' -mtime +7 -delete

  if [[ "$status" -eq 0 ]]; then
    bash "$NOTIFIER" event price-alerts-retry ok "El despacho de reintentos de alertas de precio se recupero correctamente." || true
    exit 0
  elif [[ "$status" -eq 2 ]]; then
    bash "$NOTIFIER" event price-alerts-retry failure "El despacho frecuente de alertas de precio termino con fallos parciales (degraded, codigo 2)." || true
    exit 2
  else
    bash "$NOTIFIER" event price-alerts-retry failure "El despacho frecuente de alertas de precio fallo (codigo $status)." || true
    exit "$status"
  fi
else
  LOG_FILE="$RUN_DIR/price-alerts-$STAMP.log"
  mkdir -p -- "$(dirname -- "$CATALOG_LOCK_FILE")"
  exec 9>"$CATALOG_LOCK_FILE"
  flock -n 9 || die "Ya hay una corrida de catalogo/refresco ejecutandose"

  latest_backup="$(find "$BACKUP_DIR" -maxdepth 1 -type f -name 'soloweed-*.sql.gz' -printf '%T@ %p\n' 2>/dev/null | sort -nr | head -n 1 || true)"
  [[ -n "$latest_backup" ]] || die "No existe un backup PostgreSQL reciente en $BACKUP_DIR"
  backup_path="${latest_backup#* }"
  backup_checksum="$backup_path.sha256"
  [[ -f "$backup_checksum" ]] || die "Falta checksum del backup: $backup_checksum"
  backup_epoch="$(stat -c '%Y' -- "$backup_path")"
  now_epoch="$(date +%s)"
  max_age_seconds=$((MAX_BACKUP_AGE_HOURS * 3600))
  (( now_epoch - backup_epoch <= max_age_seconds )) || die "El backup mas reciente supera ${MAX_BACKUP_AGE_HOURS}h: $backup_path"
  sha256sum --check --status "$backup_checksum" || die "Checksum invalido: $backup_checksum"

  exec > >(tee -a "$LOG_FILE") 2>&1
  printf 'SoloWeed price alerts: %s\n' "$STAMP"
  printf 'Backup verificado: %s\n' "$backup_path"

  set +e
  (cd "$PROJECT_DIR" && \
     PRICE_ALERT_REFRESH_LIMIT="$PRICE_ALERT_LIMIT" \
     PRICE_ALERT_REFRESH_STORES="$PRICE_ALERT_STORES" \
     PRICE_ALERT_REFRESH_STALE_HOURS="$PRICE_ALERT_STALE_HOURS" \
     env -u REFRESH_LIMIT -u REFRESH_STORES -u REFRESH_STALE_HOURS \
     npm run price-alerts:run)
  status=$?
  set -e

  if [[ "$status" -eq 0 ]]; then
    bash "$NOTIFIER" event price-alerts ok "El refresco diario de alertas de precio termino correctamente." || true
    find "$RUN_DIR" -maxdepth 1 -type f -name 'price-alerts-*.log' -mtime +30 -delete
    exit 0
  elif [[ "$status" -eq 2 ]]; then
    bash "$NOTIFIER" event price-alerts failure "El refresco diario de alertas de precio termino con fallos parciales (degraded, codigo 2)." || true
    exit 2
  else
    bash "$NOTIFIER" event price-alerts failure "El refresco diario de alertas de precio fallo (codigo $status)." || true
    exit "$status"
  fi
fi
