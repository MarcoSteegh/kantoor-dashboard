#!/usr/bin/env bash
# docker/php/docker-entrypoint.sh
# Start van de PHP/Apache-container in de Docker-dev-omgeving.
#
# Regelt achtereenvolgens:
#   1. .env.docker schrijven (persistent, gitignored) met DB-verbinding + CREDENTIALS_KEY
#   2. wachten tot MySQL bereikbaar is
#   3. composer install (eenmalig) voor runtime-dependencies
#   4. DB provisioneren: schema, migraties, eerste beheerder (scripts/docker-init.php)
#   5. Apache starten (exec "$@")
set -euo pipefail

APP_DIR="/var/www/html/kantoor-dashboard"
cd "$APP_DIR"

ENV_FILE="${KANTOOR_ENV_FILE:-$APP_DIR/.env.docker}"
export KANTOOR_ENV_FILE

echo "[kantoor] Config-bestand: $ENV_FILE"
if [ ! -f "$ENV_FILE" ]; then
  CREDENTIALS_KEY="${CREDENTIALS_KEY:-$(php -r 'echo bin2hex(random_bytes(32));')}"
  cat > "$ENV_FILE" <<EOF
DB_HOST=${DB_HOST:-mysql}
DB_PORT=${DB_PORT:-3306}
DB_NAME=${DB_NAME:-kantoor_dashboard}
DB_USER=${DB_USER:-kantoor}
DB_PASS=${DB_PASS:-kantoor_dev}
APP_DEBUG=true
CREDENTIALS_KEY=$CREDENTIALS_KEY
EOF
  echo "[kantoor] $ENV_FILE aangemaakt (CREDENTIALS_KEY gegenereerd)."
else
  echo "[kantoor] $ENV_FILE bestaat al."
fi

echo "[kantoor] Wachten op MySQL..."
ok=0
for _ in $(seq 1 60); do
  if php -r 'require "api/config.php"; require "api/db.php"; db();' >/dev/null 2>&1; then
    ok=1
    break
  fi
  sleep 2
done
if [ "$ok" -ne 1 ]; then
  echo "[kantoor] Fout: database niet bereikbaar binnen 120 seconden." >&2
  exit 1
fi
echo "[kantoor] Database bereikbaar."

if [ ! -f vendor/autoload.php ]; then
  echo "[kantoor] composer install draaien (eenmalig)..."
  composer install --no-dev --no-interaction --prefer-dist --no-progress
fi

echo "[kantoor] DB provisioneren (schema/migraties/admin)..."
php scripts/docker-init.php

exec "$@"
