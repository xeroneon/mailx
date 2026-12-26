# Deploying MailX

**Status: M0 is not deployed live yet.** This runbook is the plan for M1, when
the Zoho IMAP sync engine lands and `https://mail.xeroneon.dev` goes up.
Follow it exactly then; update this file with measured host facts once the
first deploy is done.

## Target

- **Host:** Little Garden apps LXC `192.168.1.111` (Docker) — the public
  `*.xeroneon.dev` apps host.
- **Stack:** `docker compose` (or the Tower-style `docker run` triad if the
  host lacks the compose plugin): `mailx-api` (`:3301`), `mailx-web` (`:3300`),
  `mailx-caddy` (`:3300 → :80`, one origin splitting `/api/*` → API).
- **Public origin:** `https://mail.xeroneon.dev` via the consolidated
  `xeroneon-apps` Cloudflare tunnel ingress →
  `http://192.168.1.111:3300` (+ proxied CNAME `mail`).
- **Data:** persistent volume/bind for `/data` (`mailx.db` — contains the
  server-side Zoho app password; keep the directory private, mode 0700).
- **Env:** copy `.env.example` and set at least:

  ```
  MAILX_PUBLIC_URL=https://mail.xeroneon.dev
  MAILX_ALLOW_SIGNUP=true     # bootstrap your account, then set false
  MAILX_SESSION_TTL_DAYS=30
  MAILX_SYNC_INTERVAL_MS=120000
  ```

## First deploy (M1)

1. Advisory git check: `git status -sb` must be clean on the commit being
   deployed; never deploy a dirty tree.
2. Build locally: `pnpm install --frozen-lockfile && pnpm check`.
3. Ship the workspace to the host and build the single image (`Dockerfile`):
   `docker build -t mailx:local .`
4. Start `api` (bind data dir → `/data`), `web` (`pnpm --dir apps/web start`,
   `PORT=3300 HOST=0.0.0.0`), and `caddy` (`-p 3300:80` with `Caddyfile`).
5. Tunnel ingress: add `mail.xeroneon.dev → http://192.168.1.111:3300` to
   `xeroneon-apps` and restart `cloudflared`; add the proxied `mail` CNAME.
6. Verify per `webapp-deploy-verification`:
   - `curl -s http://192.168.1.111:3300/api/v1/health` → `{"ok":true,"data":{"name":"mailx",...}}`
   - `curl -s -o /dev/null -w '%{http_code}' https://mail.xeroneon.dev/` → 200
   - served HTML references the freshly built asset hash, all `/assets/*` 200,
     `<link rel="stylesheet">` present in `<head>`
   - sign up via the browser (`/` → auth card → create account) and confirm
     you land in the mail shell; restart the container and confirm the session
     + account persist.
   - Public DNS check: `dig @192.168.1.254 mail.xeroneon.dev` (the LAN router
     caches NXDOMAIN for fresh subdomains ~30 min — if NXDOMAIN, note it and
     verify through Cloudflare DoH/`curl --resolve`).
7. Once signed in and the mailbox is connected, set
   `MAILX_ALLOW_SIGNUP=false` and recreate `mailx-api`.

## Upgrade

1. `git pull`, `pnpm install --frozen-lockfile`, `pnpm check`.
2. Rebuild the image + recreate the containers (SQLite migrations are additive
   and run on boot in `bootstrap()`).
3. Verify `/api/v1/health`, the served bundle hash, and one authenticated page.

## Smoke checks (no live data)

- API tests: `pnpm --filter @mailx/api test` (auth cookie + bearer, CSRF, health).
- Web local SSR: build, then from `apps/web`:
  `PORT=3199 ./node_modules/.bin/srvx --prod -s ../client dist/server/server.js`
  and curl `/` for 200 + stylesheet links + `<title>MailX</title>`.
