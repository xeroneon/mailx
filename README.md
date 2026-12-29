# MailX — your own Zoho Mail client (web + native Android)

<img src="assets/icon.svg" width="64" height="64" alt="MailX">

A self-hosted mail client for your **Zoho Mail** mailbox: a fast web app and a
native Android app, backed by a MailX server that syncs Zoho over IMAP/SMTP
into a local indexed store. No Big Tech mail UI, no Google push.

**Status: server 2.5.0 (instant mail caching), live at [mail.xeroneon.dev](https://mail.xeroneon.dev).**
Signed APK:
[`mailx-native-v1.11.0.apk`](https://git.xeroneon.dev/xeroneon/mailx-releases/releases/tag/android-v1.11.0)
(Obtainium source: `https://git.xeroneon.dev/xeroneon/mailx-releases`).

## Features

- **Mail over Zoho IMAP/SMTP:** full-folder sync (INBOX, Notification,
  Newsletter, Sent, Drafts, Archive, Snoozed, Spam, Templates, Trash),
  on-demand `BODY.PEEK[]` reading, sanitized HTML, attachment download. The
  mailbox app password stays server-side and is never returned to clients.
- **Instant mail:** recent message bodies are prefetched in the background after
  each sync (batched over one IMAP connection, inbox-first) and cached in
  SQLite/attachments; concurrent opens share one in-flight fetch. The web app
  persists its TanStack Query cache to localStorage and prefetches rows on
  hover/focus, while Android paints cached details/lists immediately and
  refreshes in the background (stale-while-revalidate) with background
  detail prefetch — opening mail feels immediate instead of showing loading
  bars.
- **Reader & organization:** star/read/unread, archive, trash/permanent delete,
  generic move, bulk select/actions, snooze (moves to Zoho Snoozed and restores
  when due), conversation threads, IMAP drafts with auto-save on close.
- **ContactsX integration:** compose autocomplete merges ContactsX contacts (ranked by
  usage counts, recorded via `POST /contacts/used`) with
  mail-history suggestions; the reader has **Add to ContactsX** for unknown
  senders (uses a scoped ContactsX API token, configured in `mailx.env`).
- **Search:** local SQLite FTS5 with operators `from:`, `subject:`,
  `in:`/`folder:`, `is:unread`, `has:attachment` — never live IMAP SEARCH.
- **Compose:** reply / reply-all / forward with `In-Reply-To`/`References`,
  signatures, reusable templates (create/edit/delete), **outgoing attachments**
  (up to 5 files / 20 MB, 10 MB each), contacts autocomplete derived privately
  from your own message history (excludes Trash/Spam and your own addresses).
- **Notifications:** UnifiedPush over a self-hosted ntfy server (no Google) for
  new INBOX mail, with quiet hours evaluated server-side, tap-to-open, and an
  in-app push diagnostics/settings screen. Web and Android can send test pushes.
- **Multiple accounts:** connect more than one Zoho mailbox to one MailX login
  and switch the active account.
- **Lists:** cursor pagination ("Load more messages") in folder views and
  search on web and Android.
- **Snooze & reliability:** snooze presets, a custom date/time (`until`),
  **Return now** from the Snoozed folder, automatic return pushes
  (UnifiedPush), bounded retries with a failure alert, offline read cache on
  web (service worker) and Android (cached folders/lists/opened bodies +
  offline search), and FTS5 attachment text/filename search.
- **Power tools (M10):** create custom IMAP folders; filters/rules evaluated on
  incoming INBOX sync (first match wins: `from`/`subject` contains → move to a
  folder, Trash, mark read, star; pause/enable/delete); rich-text HTML composer
  with formatting toolbar and **inline images** (cid attachments, sanitized
  server-side); **undo-send** (5s window) and **scheduled send** (queued raw
  MIME, retry/cancel from Settings); mbox/eml archive import (up to 500
  messages / 10 MB per file into INBOX); **passkeys** (WebAuthn login) and
  **TOTP 2FA** with one-time recovery codes (Settings → Security).
- **Security & hardening:** login/signup rate limiting with temporary lockout,
  read-only + expiring personal API tokens, active browser/device session list
  with per-session sign-out, CSP + HSTS + `nosniff`/`DENY` headers, and
  encrypted offsite backups of the MailX database (plus cached attachments)
  with a tested restore.
- **Settings:** per-user signature, appearance (System / Paper light / Carbon
  dark), notifications, API tokens, templates, and export/import of settings +
  templates as JSON (never includes passwords, sessions or token hashes).
- **Web app:** TanStack Start + React 19, Paper Signal themes (Paper light,
  Carbon dark, or System), keyboard shortcuts (`j`/`k` move, `Enter` open, `c`
  compose, `r` reply, `e` archive, `/` search, `Esc` back), responsive mobile
  drawer, installable PWA with an offline shell.
- **Android:** native Kotlin/Compose (`dev.xeroneon.mailx`, minSdk 26) with
  EncryptedSharedPreferences token storage, per-account switching, signatures,
  templates, snooze, contacts autocomplete, API token management, TOTP/recovery
  code sign-in, UnifiedPush notifications, Paper/Carbon System theming and full
  Settings/Diagnostics.

## Self-hosting

Requirements: Node 24 (or Docker), a Zoho account with an app-specific password
(Zoho Account → Security → App Passwords), and any host that can reach
`imap.zoho.com:993` and `smtp.zoho.com:587`.

The Docker container runs the API (`:3301`), the TanStack web server and a tiny
same-origin proxy (`:3300`, `/api/*` → API, everything else → web). Put your
reverse proxy/tunnel in front of `:3300`, set `MAILX_PUBLIC_URL` to your public
HTTPS origin, and back up the `/data` bind mount (`mailx.db` + cached
attachments). Key env vars: `MAILX_PUBLIC_URL`, `MAILX_ALLOW_SIGNUP=false`
(lock signup after creating your user), `MAILX_DATA_DIR`, `MAILX_TIMEZONE`,
`MAILX_SYNC_INTERVAL_MS`, `MAILX_INITIAL_SYNC_LIMIT`, `MAILX_PUSH_TIMEOUT_MS`
(see `.env.example`).

For UnifiedPush notifications, run an ntfy server and install the ntfy app on
Android as the UnifiedPush distributor. In Android MailX open drawer →
**Settings → Notifications**, choose the distributor, reconnect, and check the
linked endpoint count.

### API tokens

Create personal tokens in web **Settings → API tokens** or Android **Settings →
API tokens**. Send them as `Authorization: Bearer mxp_…`; tokens are stored
hashed server-side, show once at creation, carry full mailbox access, and can
be revoked individually.

## What's here

- **`apps/api`** — Fastify 5 + better-sqlite3. `GET /api/v1/health`,
  `POST /api/v1/auth/{signup,login,logout}`, `GET /api/v1/auth/me`. Cookie
  `mx_session` for web (HttpOnly, SameSite=Lax, Origin CSRF check) and
  `Authorization: Bearer mxs_…` device sessions for Android.
- **`apps/web`** — TanStack Start + React 19 + Router + Query, Paper Signal
  `--mx-*` tokens (Paper light + Carbon dark). Sign in, connect Zoho, folder
  sidebar with unread/total counts, paginated message list, sanitized HTML
  reader with attachments, mark read/unread, mobile folder selector.
- **`apps/android`** — native Kotlin/Compose client (`dev.xeroneon.mailx`,
  minSdk 26, compile/target 36): sign-in with masked password + eye toggle,
  revocable device bearer token in EncryptedSharedPreferences, connect Zoho
  screen, folder selector, message list + reader, compose and reply/reply-all/
  forward with the conversation view and a card-based full-screen reader;
  system Back returns from message/drawer/composer; closing the composer
  auto-saves drafts. Signed releases go to
  Forgejo `xeroneon/mailx-releases`; v1.10.0 is the latest release there.
- **`packages/contract`** — zod schemas + JSON fixtures shared by TS and Kotlin
  tests (source of truth for `/api/v1`).
- **`packages/core`** — pure helpers: scrypt password hashing, token hashing,
  validation, address parsing, subject normalization, thread root, Zoho folder
  role mapping, snippets.
- **`packages/db`** — SQLite schema (users, sessions, accounts, folders,
  messages, attachments, `mail_fts` FTS5) and repos.
- **`packages/ui`** — design tokens (`--mx-*`).

## Quick start

```bash
pnpm install
pnpm build
pnpm --filter @mailx/api dev        # API on :3301
pnpm --filter @mailx/web dev        # web on :3300 (proxies /api -> :3301)
```

Or the whole stack in Docker (Caddy one-origin on `:3300`):

```bash
cp .env.example .env
docker compose --env-file .env up -d --build
```

Open `http://localhost:3300`, create an account, and you land in the MailX
shell.

## Quality gate

```bash
pnpm check   # lint + typecheck + test + build across the monorepo
```

Android (JDK 21 + Android SDK 36; one Gradle build at a time):

```bash
cd apps/android
flock /tmp/orb-gradle.lock ./gradlew --no-daemon :app:assembleDebug :app:testDebugUnitTest
```

## Design & docs

- [docs/PLAN.md](docs/PLAN.md) — architecture, locked decisions, Zoho IMAP
  specifics, data model, API, milestone ladder (M0–M6 all complete).
- [docs/DEPLOY.md](docs/DEPLOY.md) — live deployment notes, hardening, gotchas.
- [docs/build-apk.md](docs/build-apk.md) — Android signed release procedure.
- [docs/LOGO.md](docs/LOGO.md) — MailX mark geometry and asset generation.

## Security notes

- Mailbox passwords and SMTP credentials are write-only from the client's
  perspective; session and API tokens are stored hashed (SHA-256), sessions are
  revocable, and cookie-authenticated mutations enforce an Origin CSRF check.
- Remote HTML is sanitized server-side; attachments are served with
  `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`.
- Responses include `X-Content-Type-Options`, `X-Frame-Options: DENY`,
  `Referrer-Policy: no-referrer` and a restrictive `Permissions-Policy`.
- The PWA service worker caches only the offline shell/static assets — never
  mail content, API responses or authenticated HTML.

## License

AGPL-3.0. See [LICENSE](LICENSE). Security: see [SECURITY.md](SECURITY.md).
