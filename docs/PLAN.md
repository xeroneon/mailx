# MailX — self-hosted Zoho Mail client (web + native Android)

MailX is the user's own mail client for their **Zoho Mail** mailbox
(`xeroneon@xeroneon.dev`): a self-hosted web app and a first-class native
Android app (Kotlin/Compose), both backed by a MailX server that talks to
Zoho over **IMAP + SMTP** and keeps a local indexed mail store so search,
reading and the phone are fast and not throttled by Zoho.

Status: **M10 + M11 complete + server 2.5.0 instant mail caching / Android
v1.11.0** — live at
`https://mail.xeroneon.dev` on Egghead (`192.168.1.108`) docker. Server 2.5.0
prefetches recent bodies in batches after sync and dedupes in-flight fetches;
web persists the query cache and prefetches on hover; Android v1.11.0 paints
cached mail instantly and refreshes in the background. M0–M9
complete (auth, Zoho IMAP sync, reader, threading, drafts, FTS5 search,
organization, UnifiedPush ntfy, settings, contacts, accounts, PWA, tokens/
templates/snooze/export, attachments/pagination, hardening/backups, snooze
reliability/offline cache/attachment search). M10 complete: custom folders +
filters/rules, rich HTML compose with inline cid images, undo-send + scheduled
send, TOTP 2FA + WebAuthn passkeys, mbox/eml import (full web UI; Android
v1.7.0 adds 2FA sign-in and API compatibility). Native Android v1.7.0 on
Forgejo `xeroneon/mailx-releases`. Next: Android M10 UI parity if wanted.

Repo: Forgejo `xeroneon/mailx` (+ public GitHub mirror `xeroneon/mailx`,
AGPL-3.0). Android releases: Forgejo `xeroneon/mailx-releases` (Obtainium).
Live origin: `https://mail.xeroneon.dev`.

## 1. Locked decisions

| # | Decision |
|---|---|
| D1 | **Zoho over IMAP/SMTP is the mail transport.** Already proven on this mailbox (`imap.zoho.com:993` SSL, `smtp.zoho.com:587` STARTTLS, AUTH LOGIN, Zoho app-specific password). No OAuth app registration, no Google/FCM. The Zoho REST API is a later optional transport (M6) — nothing in the contract assumes IMAP-only. |
| D2 | **Zoho credentials live server-side only.** The server stores the mailbox app password in its data dir and never returns it to browser or phone (like CalendarX stores CalDAV creds). The phone holds only a revocable MailX bearer session token. |
| D3 | **Local indexed store is the read model.** A background sync engine pulls envelopes + flags into SQLite and indexes them in FTS5; bodies are fetched on demand (`BODY.PEEK[]`, never marking `\Seen`) and cached. Search and lists read local SQLite, never live IMAP search (Zoho throttles repeated searches and evaluates `SINCE` in its own timezone). |
| D4 | **Open source from day 1**, AGPL-3.0, Forgejo + public GitHub mirror. Same pnpm/Turborepo/TanStack/Fastify conventions as DriveX. |
| D5 | **Native Android is first-class from the start** — Kotlin/Compose, no Capacitor wrapper. Every milestone ships web AND Android. |
| D6 | **One origin, two transports, one session store.** Caddy serves `/api/*` → API and everything else → web. Web = HttpOnly `mx_session` cookie (+ Origin CSRF check on mutations). Android = `Authorization: Bearer <token>` (`mxs_…`) from `client:"device"` login. Same `sessions` table, tokens stored as SHA-256 only. |
| D7 | **Push notifications = UnifiedPush over the self-hosted ntfy gateway** (no Google). Server fires on new mail recorded by the sync engine. |

## 2. Architecture

```
Zoho Mail (IMAP :993 / SMTP :587)
        │  imapflow + mailparser   nodemailer
        ▼                            ▲
┌────────────────────────── MailX API (Fastify 5, :3301) ──────────────────────────┐
│  auth (cookie + bearer)   sync engine (per-account timer)   send + Sent append   │
│  local store: SQLite (mailx.db) — accounts, folders, messages, attachments,      │
│               mail_fts (FTS5), sessions, users                                    │
└──────────────────────────────────────────────────────────────────────────────────┘
        ▲ /api/v1 (JSON)                       ▲ /api/v1 (JSON, bearer)
┌──────────────────────────────┐   ┌───────────────────────────────────────────────┐
│ apps/web — TanStack Start    │   │ apps/android — Kotlin + Compose              │
│ React 19 + Router + Query    │   │ OkHttp + kotlinx.serialization + Room cache  │
│ --mx-* tokens, Linear-ish UI │   │ UnifiedPush (ntfy), EncryptedSharedPreferences│
└──────────────────────────────┘   └───────────────────────────────────────────────┘
        Caddy :3300 (one origin)               signed APK → xeroneon/mailx-releases
```

### Processes

- **`apps/api`** (Fastify 5 + better-sqlite3): auth, accounts, sync engine
  (IMAP), send (SMTP), local SQLite index, FTS search, UnifiedPush fan-out,
  `/api/v1/*`. Data dir `MAILX_DATA_DIR`: `mailx.db` (+ future blob/attachment
  cache).
- **`apps/web`** (TanStack Start SSR): auth screens, mail shell (sidebar with
  Zoho folders, message list, reading pane, compose). Dev on `:3300`, proxies
  `/api` → `:3301`.
- **`apps/android`** (Kotlin/Compose, `dev.xeroneon.mailx`, minSdk 26,
  compile/target 36): native login, folder list, message list/reader,
  compose, Room offline cache, UnifiedPush connector (ntfy).
- **`packages/*`**:
  - `contract` — zod schemas + JSON fixtures shared by TS and Kotlin tests
    (source of truth for `/api/v1`).
  - `core` — pure helpers: crypto (scrypt, token hashing), ids, validation,
    address parsing, subject normalization, thread root, folder-role mapping,
    snippets, sort order. Unit-tested, no I/O.
  - `db` — SQLite schema (additive/idempotent boot DDL), repos.
  - `ui` — `tokens.css` (`--mx-*`), the single source of colour.

### Data model (SQLite, additive DDL)

- `users` (id, email unique, display_name, password_hash scrypt, role, status,
  created_at)
- `sessions` (id, token_hash unique sha256, user_id, kind `browser|device`,
  device_name, created_at, last_used_at, expires_at, revoked_at)
- `accounts` (id, user_id, provider `zoho`, email, display_name,
  imap_host/imap_port/imap_secure, smtp_host/smtp_port/smtp_secure, username,
  password — server-side secret, created_at, updated_at)
- `folders` (id, account_id, name, path — IMAP mailbox name, delimiter, role,
  special_use, uid_validity, uid_next, unread_count, total_count,
  last_synced_at, sort_order)
- `messages` (id, account_id, folder_id, uid, message_id, thread_id,
  references_json, in_reply_to, subject, from_json, to_json, cc_json,
  date_ms, internal_date_ms, size_bytes, flags_json, seen, starred, flagged,
  answered, has_attachments, snippet, body_text, body_html, raw_headers,
  fetched_body_at, created_at, updated_at; UNIQUE(folder_id, uid))
- `attachments` (id, message_id, filename, content_type, size_bytes,
  content_id, part_id)
- `mail_fts` — FTS5 virtual table (`message_id UNINDEXED, subject, from_text,
  to_text, snippet, body_text`, unicode61) kept in sync by repo helpers.

### Zoho mailbox specifics (from the live mailbox)

- Folders are **server-side filtered**: `INBOX`, `Notification`, `Newsletter`,
  `Spam`, `Archive`, `Snoozed`, `Sent`, `Drafts`, `Templates`, `Trash`.
  "Today's mail" is NOT all in INBOX — every folder is synced and listed.
- Folder roles: INBOX→inbox, Sent→sent, Drafts→drafts, Trash→trash, Spam→spam,
  Archive→archive, Snoozed→snooze, Notification→notification,
  Newsletter→newsletter, Templates→templates, everything else→other.
  `folderRole()` in `packages/core/src/mail.ts` is the single mapping.
- IMAP pitfalls that shape the engine (all learned on this mailbox):
  - `fetch(id, 'INTERNALDATE FROM')` fails `BAD [CLIENTBUG]`; wrap data items
    in parens: `fetch(uid, '(BODY.PEEK[HEADER.FIELDS (DATE FROM SUBJECT)])')`.
  - `BODY.PEEK[]` / `BODY.PEEK[HEADER.FIELDS …]` so reading never sets `\Seen`.
  - Zoho throttles repeated `SEARCH`; use `UID SEARCH UID <last+1>:*` or
    `UID FETCH` ranges from `uid_validity`/`uid_next` and keep state in
    `folders`. Filter days by parsed `Date` header in the app timezone, not
    `SINCE`.
  - A failed command can drop the connection back to AUTH state — reconnect
    per folder sweep and wrap per-folder work.
  - Multipart bodies need `msg.walk()` + `get_payload(decode=True)`; HTML is
    sanitized server-side (never inject raw mail HTML into the web app
    without sanitizing; CSP + sandbox for remote content).
  - Sending must append the sent copy to `Sent` and set `In-Reply-To` /
    `References` for threading; verify the copy in `Sent`.

### API surface (`/api/v1`)

M0 implements: `GET /health`, `POST /auth/signup`, `POST /auth/login`,
`POST /auth/logout`, `GET /auth/me`.
M1 adds: accounts connect/list/sync, folders, folder messages, message detail
(BODY.PEEK), mark read, attachment download.
M2 adds: `POST /messages/send` (`{accountId,to,cc?,subject?,text,inReplyTo?,draftMessageId?}`),
`GET /messages/:id/thread` (conversation across folders, dedup by Message-ID,
hides Trash/Spam of other folders), `POST /drafts` (create or replace a draft
in Zoho Drafts by Message-ID) and `DELETE /drafts?accountId=&messageId=`.
M3 adds: `GET /search?q=&limit=` — FTS5 text + operators `from:`, `subject:`,
`is:unread`, `has:attachment`, `in:`/`folder:`; returns `{items,total}`.
`PATCH /messages/:id/flags` `{seen?,starred?,flagged?}`,
`POST /messages/:id/move` `{folderId}`, `POST /messages/:id/archive`,
`DELETE /messages/:id` (trash, then permanent from Trash),
`POST /messages/bulk` `{ids[],action: archive|trash|read|unread|star|unstar}`.
M4 adds: `GET/PUT /push/settings`, `POST /push/register`
`{endpoint,instance,deviceName?}`, `DELETE /push/register?instance=`,
`POST /push/test`.
M5 adds: `GET/PUT /settings` `{signature, theme: system|dark|light}`,
`GET /contacts?q=&limit=` (contacts derived from message history).
`GET /search?q=&limit=&cursor=` (`nextCursor` = opaque `dateMs:uid`),
`POST /uploads?filename=&type=` (raw `application/octet-stream`, 10 MB/file,
5 files / 20 MB per message; staged upload id referenced as
`attachments: [{uploadId}]` on `/messages/send` and `/drafts`).
M8 adds: `GET /auth/sessions` (`{sessions:[{..., current}]}`),
`DELETE /auth/sessions/:id`; API tokens accept optional `scope`
(`full|read_only`) + `expiresInDays` (1..365), list includes `scope` and
`expiresAt`; `GET /health` includes server `time`. Login/signup return 429
`rate_limited` + `Retry-After` after configured attempts/lockout.
M9 adds: `POST /messages/:id/snooze {minutes?|until?}`, `POST
/messages/:id/unsnooze` (`{returned, folderId}`); `/snoozes` also returns
`subject`, `attempts`, `lastError`, `failed`; attachment text search is folded
into `GET /search` (matches attachment text/filename via `attachment_fts`).
M6 adds: `GET/POST /tokens`, `DELETE /tokens/:id`; `GET/POST /templates`,
`PATCH/DELETE /templates/:id`; `POST /messages/:id/snooze {minutes}`,
`GET /snoozes`; `GET /export`, `POST /import`. API tokens authenticate with
`Authorization: Bearer mxp_…` (hashed at rest, full mailbox access, revocable).
Envelope: `{ok:true,data}` / `{ok:false,error:{code,message,details?}}`.
Errors never 403 an unauthorized resource — unknown/foreign → 404.

### Sync engine (M1)

- Per-account connection manager (`imapflow`), one connection per account,
  reconnect on error; poll every `MAILX_SYNC_INTERVAL_MS` (default 120 s).
- Pass 1: `list()` mailboxes → upsert `folders` with `role`, `uid_validity`,
  `uid_next`, counts.
- Pass 2 per folder: if UIDVALIDITY changed → reset folder rows; fetch
  envelopes for UIDs ≥ last seen (or newest N on first sync), parse with
  `mailparser` headers only, upsert `messages`, update FTS, counts.
- Body fetch on message open (server route): `BODY.PEEK[]`, parse, sanitize
  HTML, cache `body_text`/`body_html`/attachments on the row.
- Sending (M2): `nodemailer` via Zoho SMTP with the stored app password. Zoho
  SMTP auto-saves the message to `Sent`, so after sending the API first looks
  for our `Message-ID` among the latest Sent UIDs and only IMAP-appends the
  raw copy if no auto-saved copy appears (prevents duplicates). `References`
  inherited from the parent message in SQLite are added to replies.

### Android (M0 skeleton)

- `apps/android` — Gradle 8.14.3, AGP 8.13.0, Kotlin 2.0.21, Compose BOM
  1.7.6, JDK 21, compile/target 36, minSdk 26. Toolchain pinned to the
  DriveX/CalendarX known-good set; serialize builds with
  `flock /tmp/orb-gradle.lock ./gradlew --no-daemon …`.
- Login screen → `POST /api/v1/auth/login` with `client:"device"` → bearer
  token in `EncryptedSharedPreferences` (Keystore AES-256-GCM). Origin is
  fixed to `https://mail.xeroneon.dev` (LAN override allowed at sign-in like
  DriveX's instance origin probe).
- Later milestones: Room cache for folders/messages, reader + compose,
  UnifiedPush connector (`org.unifiedpush.android:connector`, tink dedupe
  trap), sidebar drawer navigation (not a 3-dot overflow), dark-first tokens.
- Releases: signed APK `mailx-native-v<ver>.apk` → Forgejo
  `xeroneon/mailx-releases`, tag `android-v<ver>`, versionCode
  `major*10000+minor*100+patch`; verify anonymously with sha256 + apksigner.
  Signing keystore at `~/.secrets/mailx/mailx.keystore`, env at
  `~/.secrets/xeroneon-mailx-android-signing.env` (generate on first release).

### Deployment

- One Docker image (root `Dockerfile`), docker-compose with `api`, `web`,
  `caddy` on one origin (`:3300` public container port, API `:3301`).
- Target host: **Egghead (`192.168.1.108`)** docker (where CalendarX /
  FinancialsX / Life Dash / BackstockX / DriveX run; host has `/mnt/cache`
  headroom), data bind `/mnt/user/appdata/mailx/data:/data`; single container
  `mailx` (`docker/entrypoint.sh` runs API `:3301` + web `:3300`); tunnel
  ingress `mail.xeroneon.dev → http://192.168.1.108:3300` + proxied CNAME to
  the `xeroneon-apps` tunnel. Details: `docs/DEPLOY.md`.
- Env: `MAILX_*` (see `.env.example`).

## 3. Milestone ladder

| Milestone | Scope | State |
|---|---|---|
| **M0 foundations** | monorepo + contract/core/db/ui; API health + auth (cookie + bearer), SQLite schema incl. mail tables + FTS; web auth shell (login/signup + logged-in placeholder); Android skeleton (login + token store); Docker stack; logo; docs; Forgejo + GitHub + T3 project | **DONE** |
| **M1 Zoho connect + inbox** | account connect (Zoho IMAP app password, test connection), sync engine + folder mapping, sidebar folders, message list, reader with sanitized HTML + attachments, Android folders/list/reader, live deploy to mail.xeroneon.dev | **DONE** |
| **M2 compose + threading** | compose/reply/forward (SMTP + Sent append), drafts saved over IMAP, In-Reply-To/References threading, conversation view, Android compose/reply | **DONE** |
| **M3 search + organization** | FTS search UI + operators (from:, subject:, has:attachment, is:unread, folder:), flags (read/star/flag), move/delete/archive, bulk actions, attachments download, Android search/filters | **DONE** |
| **M4 notifications** | UnifiedPush (ntfy gateway) new-mail push, Android connector + channel + tap-to-open, unread badges, quiet hours | **DONE** |
| **M5 polish** | PWA/offline, contacts autocomplete from history, signatures/settings, multiple accounts, keyboard shortcuts (j/k/c/r/e), dark/light + mobile responsive pass | **DONE** |
| **M6 hardening / extras** | self-host docs + public release, optional Zoho REST API transport, app passwords/API tokens, templates/snooze, import/export | **DONE** (Zoho REST transport remains optional/unimplemented; IMAP/SMTP is the transport) |
| **M7 mail completeness** | outgoing attachments (upload + SMTP MIME + drafts), folder/search pagination ("Load more"), template editing in web + Android, Android JSON import | **DONE** |
| **M8 production hardening** | encrypted offsite backup of `mailx.db` (+ cached files) + restore drill, Uptime Kuma + sync-staleness alerts, login/signup rate limiting + lockout, CSP/HSTS, token expiry/read-only scope, active-sessions list/revoke UI | **DONE** |
| **M9 reliability & notifications** | snooze-return push, snooze "Return now" + custom date/time + retry cap/alerts, offline read cache (PWA + Android), attachment cache pruning + attachment text search | **DONE** |
| **M10 power features** | custom folders/labels + filters/rules, rich-text/HTML compose + inline images, undo-send + scheduled send, passkeys/2FA, mbox/eml import | **DONE** (server + web full; Android v1.7.0 = 2FA sign-in + API compatibility, remaining mobile power UI optional follow-up) |

Parked intentionally (not in the ladder): Zoho REST transport (IMAP/SMTP proven),
web push (would require vendor push services; UnifiedPush/ntfy is the path).

## 4. Invariants any MailX change must keep

- **Secrets never leave the server.** Mailbox password is write-only from the
  client's perspective; GET account responses never include it. Session tokens
  stored hashed. Password inputs masked by default with an explicit reveal
  toggle on web and Android (DriveX convention).
- **Never mark mail read as a side-effect of sync/listing.** Use
  `BODY.PEEK` / `BODY.PEEK[HEADER.FIELDS …]`. Only an explicit user action
  sets `\Seen` (or disables it: read/unread toggle).
- **Every folder is visible.** Zoho routes bulk mail out of INBOX; never show
  only INBOX for counts or sync.
- **Local search, not live IMAP SEARCH.** Any new list/search feature reads
  SQLite (`mail_fts`); FTS rows are written in the same repo helpers that
  write messages (keep them in sync on insert/update/delete).
- **Remote HTML is untrusted.** Sanitize body HTML server-side; never render
  raw mail HTML same-origin without sanitization; block remote content by
  default; attachments served with `Content-Disposition: attachment` +
  `X-Content-Type-Options: nosniff` (DriveX content-serving rules).
- **Both clients or it isn't done** — each milestone ships web AND Android
  (Android validated by JVM tests + APK checks; say what's device-manual).
- **Additive SQLite migrations** (`ensureColumn`, idempotent CREATE IF NOT
  EXISTS) per the `sqlite-schema-migrations` skill.
- **UI conventions** follow DriveX/CalendarX: pnpm + Turborepo, TanStack
  Start + Router + Query, vitest (node env, pure helpers unit-tested — no
  jsdom component tests), srvx production server, `--mx-*` tokens, Linear-ish
  dark-first surfaces, native Android Compose with Material 3 + custom
  tokens, sidebar drawer (no 3-dot overflow), floating bottom nav on Android.

## 5. Repo layout

```
apps/
  api/        Fastify 5 — auth, (M1) sync engine, /api/v1
  web/        TanStack Start SSR app
  android/    Gradle Kotlin/Compose native client (dev.xeroneon.mailx)
packages/
  contract/   zod schemas + fixtures
  core/       pure helpers (crypto, mail parsing, roles, threading)
  db/         SQLite schema + repos
  ui/         --mx-* tokens.css
docs/         PLAN.md, DEPLOY.md, build-apk.md, icon-concepts/
assets/       icon.svg (repo/README mark)
docker-compose.yml, Dockerfile, Caddyfile, .env.example
```
