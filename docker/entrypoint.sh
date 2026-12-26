#!/bin/sh
# MailX container entrypoint — starts the API (:3301), the web app on an
# internal port (:3307), and the small same-origin splitter on :3300 that sends
# /api/* to the API and everything else to the web SSR server.
set -e

: "${API_PORT:=3301}"
: "${WEB_PORT:=3307}"
: "${PROXY_PORT:=3300}"
: "${MAILX_DATA_DIR:=/data}"

cd /app
MAILX_PORT="$API_PORT" node apps/api/dist/index.js &
API_PID=$!

cd /app/apps/web
PORT="$WEB_PORT" HOST=127.0.0.1 ./node_modules/.bin/srvx --prod -s ../client dist/server/server.js &
WEB_PID=$!

cd /app
PROXY_PORT="$PROXY_PORT" API_UPSTREAM="http://127.0.0.1:$API_PORT" WEB_UPSTREAM="http://127.0.0.1:$WEB_PORT" \
  node docker/proxy.mjs &
PROXY_PID=$!

trap 'kill "$API_PID" "$WEB_PID" "$PROXY_PID" 2>/dev/null || true' INT TERM
wait "$API_PID" "$WEB_PID" "$PROXY_PID"
