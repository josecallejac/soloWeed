#!/usr/bin/env bash

# Instala y activa los timers de operacion para el usuario del servidor.
set -Eeuo pipefail
IFS=$'\n\t'

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd -- "$SCRIPT_DIR/../.." && pwd)"
UNIT_SOURCE_DIR="$SCRIPT_DIR/systemd"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"

[[ -d "$UNIT_SOURCE_DIR" ]] || { printf 'No existe %s\n' "$UNIT_SOURCE_DIR" >&2; exit 1; }
command -v systemctl >/dev/null 2>&1 || { printf 'systemctl no esta instalado\n' >&2; exit 1; }

ENABLE_PRICE_ALERTS_TIMER="${ENABLE_PRICE_ALERTS_TIMER:-0}"
[[ "$ENABLE_PRICE_ALERTS_TIMER" == "0" || "$ENABLE_PRICE_ALERTS_TIMER" == "1" ]] || {
  printf 'ENABLE_PRICE_ALERTS_TIMER debe ser 0 o 1\n' >&2
  exit 2
}

mkdir -p -- "$UNIT_DIR"
for template in "$UNIT_SOURCE_DIR"/*.service "$UNIT_SOURCE_DIR"/*.timer; do
  [[ -f "$template" ]] || continue
  unit_name="$(basename -- "$template")"
  target="$UNIT_DIR/$unit_name"
  sed "s|__SOLOWEED_PROJECT_DIR__|$PROJECT_DIR|g" "$template" > "$target.tmp"
  install -m 0644 "$target.tmp" "$target"
  rm -f -- "$target.tmp"
done

systemctl --user daemon-reload
timers=(soloweed-backup.timer soloweed-catalog.timer soloweed-healthcheck.timer)
if [[ "$ENABLE_PRICE_ALERTS_TIMER" == "1" ]]; then
  timers+=(soloweed-price-alerts.timer soloweed-price-alerts-retry.timer)
fi
systemctl --user enable --now "${timers[@]}"

if command -v loginctl >/dev/null 2>&1; then
  linger_state="$(loginctl show-user "$USER" -p Linger --value 2>/dev/null || true)"
  if [[ "$linger_state" != "yes" ]]; then
    printf 'WARNING: Linger=%s para %s. Ejecuta `sudo loginctl enable-linger %s` para que los timers corran sin sesion SSH activa.\n' "${linger_state:-no}" "$USER" "$USER" >&2
  fi
fi

systemctl --user list-timers --all "${timers[@]}"
