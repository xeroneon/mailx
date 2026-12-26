#!/bin/sh
# MailX container entrypoint — starts the API (:3301) and the web app (:3300)
# in one container. The web app calls the API same-origin via Caddy in compose,
# or through the tunnel/Caddy split in a single-container deploy.
set -e

: "${API_PORT:=3301}"
: "${WEB_PORT:=3300}"
: "${MAILX_DATA_DIR:=/data}"

cd /app
MAILX_PORT="$API_PORT" node apps/api/dist/index.js &
API_PID=$!

cd /app/apps/web
PORT="$WEB_PORT" HOST=0.0.0.0 ./node_modules/.bin/srvx --prod -s ../client dist/server/server.js &
WEB_PID=$!

trap 'kill "$API_PID" "$WEB_PID" 2>/dev/null || true' INT TERM
wait "$API_PID" "$WEB_PID"
