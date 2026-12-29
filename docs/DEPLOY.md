# Deploying MailX

**Status: M1 deployed live 2026-12-26 at `https://mail.xeroneon.dev`**
(Egghead `192.168.1.108`, single Docker container `mailx`).

## Live facts (verify before changing)

- **Host:** Egghead `192.168.1.108`, Docker container **`mailx`**
  (`--restart unless-stopped --user 1000:1000`), image `mailx:egghead<stamp>`.
  One container runs three processes via `docker/entrypoint.sh`:
  - API `node apps/api/dist/index.js` on `:3301`
  - web SSR `srvx --prod` on `127.0.0.1:3307` (internal)
  - same-origin splitter `node docker/proxy.mjs` on `:3300` (`/api/*` → API,
    everything else → web). The tunnel ingress only reaches `:3300`.
- **Data:** `/mnt/user/appdata/mailx/data` → `/data` (SQLite `mailx.db` holds
  the server-side Zoho app password — dir mode 0700). Attachments cached under
  `/data/attachments/<messageId>/`.
- **Env:** `/mnt/user/appdata/mailx/mailx.env` (0600) — `MAILX_DATA_DIR=/data`,
  `MAILX_HOST=0.0.0.0`, `MAILX_PORT=3301`, `MAILX_PUBLIC_URL=https://mail.xeroneon.dev`,
  `MAILX_ALLOW_SIGNUP=false`, `MAILX_SESSION_TTL_DAYS=30`,
  `MAILX_LOG_LEVEL=info`, `MAILX_SYNC_INTERVAL_MS=120000`,
  `MAILX_INITIAL_SYNC_LIMIT=120`, `MAILX_SYNC_ENABLED=true`.
- **Tunnel:** `xeroneon-apps` ingress
  `mail.xeroneon.dev → http://192.168.1.108:3300` + proxied CNAME `mail` →
  `52b80214-ce5d-498e-b877-f74cd46c2f3d.cfargotunnel.com`; restart
  `cloudflared-xeroneon-apps` on Egghead after ingress edits.
- **Public check:** `curl -s https://mail.xeroneon.dev/api/v1/health` →
  `{"ok":true,"data":{"name":"mailx","version":"0.1.0","status":"ok"}}`.
  Cloudflare blocks Python-urllib's default UA with 403 code 1010 — use curl or
  a `curl/8` User-Agent. The public HTML references the `/assets/index-*.js`,
  `app-*.css`, `tokens-*.css` hashes from the latest build.
- **Account bootstrap (done):** MailX user `xeroneon@xeroneon.dev` — password
  in Vaultwarden `MailX (mail.xeroneon.dev)` (shared Agent-Shared collection);
  Zoho mailbox connected server-side using the app password stored in
  Vaultwarden as `Zoho Mail IMAP (life-dash)`. `MAILX_ALLOW_SIGNUP=false`.
  Local Hermes copies: `~/.hermes/secrets/mailx-account.json` (0600).
- **Sync cadence:** periodic IMAP sweep every 2 min + on boot + after connect;
  manual Sync button calls `POST /api/v1/accounts/:id/sync`. First sweep pulls
  the newest `MAILX_INITIAL_SYNC_LIMIT` envelopes per folder; later sweeps are
  incremental by UID. If Zoho drops a connection ("Unexpected close") the
  gateway retries once, and a folder failure is recorded in `lastSyncError`
  while remaining folders still sync.
- **Mailbox snapshot at launch:** 10/10 folders synced (INBOX 181,
  Notification 165, Newsletter 252, Sent 23, Drafts 0, Snoozed 0, Archive 0,
  Spam 8, Trash 605, Templates 0).
- **M2 sending (live since 2026-12-26):** `POST /api/v1/messages/send` sends
  via `smtp.zoho.com:587` (STARTTLS, stored app password) with `nodemailer`.
  Zoho SMTP auto-saves the sent message to `Sent`; the route polls the latest
  Sent UIDs for our generated `Message-ID` first and only IMAP-appends the raw
  copy if Zoho didn't save one (so Sent never has duplicates). Replies inherit
  the parent's `References` from SQLite and add `In-Reply-To`/`References`.
  `GET /api/v1/messages/:id/thread` groups the conversation across folders
  (prefers INBOX over duplicate copies by Message-ID, hides foreign Trash/Spam).
  Web + Android both expose Compose, Reply, Reply all, Forward, Edit draft,
  Save/Update draft and Delete draft. Drafts are IMAP `APPEND`ed to Zoho
  Drafts with `\Draft \Seen`; updates delete the previous draft UID found by
  Message-ID and append the new raw message with the same Message-ID; sending
  an edited draft removes the draft (`draftMessageId` on send). Closing the
  composer (Cancel/Close, backdrop, Android Back) auto-saves drafts when there
  is content, without a manual Save button; an unchanged existing draft closes
  without rewriting. Android system Back closes the reader/drawer/composer
  first instead of exiting the app (v1.1.2). v1.1.3 refreshes every Android
  surface (auth, connect, mail list, drawer, compose, reader) around shared
  rounded cards, initials avatars, pill actions and inline notice banners;
  web composer supports Esc (close + auto-save), auto-focused To, and
  Cmd/Ctrl+Enter to send.
- **Search (M3, live 2026-12-26):** `GET /api/v1/search?q=` parses `from:`,
  `subject:`, `in:`/`folder:` (name/path/role), `is:unread` and
  `has:attachment`, passes remaining words to FTS5 `mail_fts`; excludes
  Trash/Spam unless a folder operator names one. Web shows a search field in
  the list header with clear button, result count and folder tag per hit;
  Android has a rounded search field under the toolbar, shows folder labels,
  and clears on folder change. Note `has:attachment` only matches messages
  whose body/attachments were already fetched (envelope sync doesn't carry
  attachment info).
- **Orb-style card lists (v1.1.4):** Android and web mail lists now mirror the
  Orb library row cards — 12dp insets 6/4 on the black canvas, `#151A24` card
  with horizontal violet wash (stronger unread), subject first, meta sender +
  time (plus folder in search), 2-line snippet, neutral "with attachment"
  marker. Consulted  `~/orb/app/.../library/LibraryScreen.kt` +
  `LibrarySpec.kt` as the design reference.
- **Organization (M3, live 2026-12-26):** `PATCH /messages/:id/flags` updates
  `\Seen`/`\Flagged` via IMAP and mirrors `seen/starred/flagged` + `flags_json`
  locally (repo `updateMessageFlags`); `POST /messages/:id/move` moves via
  ImapFlow `messageMove`, deletes the local row + FTS (`deleteMessageLocal`),
  triggers `syncAccount` (destination reindexes on next sync);
  `POST /messages/:id/archive` picks folder role/path archive; `DELETE
  /messages/:id` moves to Trash unless already in Trash, then permanently
  IMAP-deletes. Web reader actions: Star, Mark unread/read, Archive, Trash/
  Delete forever. Android reader chips mirror these and update lists/counters
  locally. Auto-mark-read on open is guarded (`autoReadRef` web) so "Mark
  unread" isn't immediately re-read. Verified live end-to-end on a self-sent
  test message: star → unread → archive (reindexed in Archive) → trash →
  permanent delete from Trash. Bulk selection still to do.
- **M3 completion (live 2026-12-26):** `POST /messages/bulk {ids, action}`
  handles archive/trash/read/unread/star/unstar per id, reporting
  `{updated, failed}` (max 100 ids); one sync trigger after moves. Web list has
  Select mode with checkboxes + bulk toolbar; Android long-press enters
  selection mode with a horizontal action bar (Back exits). Web reader has a
  Move-to dropdown; Android reader "Move…" opens a folder picker dialog.
  Android attachment chips enqueue an authenticated DownloadManager download.
  Live-verified bulk: star (1 updated + 1 missing failed) → archive (star
  preserved) → trash → permanent delete; cleanup left Trash empty.
- **M4 UnifiedPush notifications (live 2026-12-26):** push tables
  (`push_endpoints`, `notification_prefs`, `push_deliveries` dedupe);
  `PushNotifier` in `apps/api/src/mail/push.ts` posts JSON payloads
  `{title,message,messageId,accountId,url}` to each registered endpoint with
  `Content-Type: application/json`, `X-Title` (ASCII-safe) and `X-Tags: email`.
  SyncEngine emits `NewMailEvent` only for unseen incremental INBOX inserts
  (never on initial sync, never self-sent). Quiet hours default 22:00–07:00
  evaluated in `MAILX_TIMEZONE` (default America/Los_Angeles), wraps midnight;
  `POST /push/test` bypasses quiet hours and is what web Notifications panel
  uses. Web sidebar → Notifications panel toggles enabled, edits quiet
  start/end (HH:MM) with save on blur, shows endpoint count/timezone and test
  button. Android uses UnifiedPush connector 3.0.10: `MailXPushService`
  extends `PushService`, registers `POST /push/register` on `onNewEndpoint`,
  builds channel `mailx_new_mail` with `ic_stat_mailx`, deep-links tapped
  notifications via `MainActivity.EXTRA_MESSAGE_ID` →
  `MailXApplication.pendingPushMessageId` → `MailXApp` opens the message;
  `UnifiedPush.tryUseCurrentOrDefaultDistributor` then register on SignedIn;
  sign-out unregisters endpoint + distributor; POST_NOTIFICATIONS requested in
  MainActivity.
  - **Android dependency trap:** connector 3.3.6 is compiled with Kotlin 2.2
    metadata (incompatible with project Kotlin 2.0.21) and pulls JVM `tink`
    which collides with `tink-android` from security-crypto. Use connector
    **3.0.10** and exclude `com.google.crypto.tink:tink`, pinning
    `tink-android:1.17.0`.
  - **Live check:** registered a throwaway ntfy endpoint
    `http://192.168.1.111:2586/mailx-probe-<hex>`, `POST /push/test` returned
    `{sent:1,failed:0}`, and the ntfy topic poll showed the JSON payload; then
    unregistered the probe (endpointCount 0). Real phone delivery awaits the
    user's Android test with the ntfy distributor.
  - Quiet-hours unit tests cover wrap/inside/outside/disabled; notifier tests
    cover per-endpoint dedupe + self-skip; sync test covers incremental-only
    new-mail events.
- **v1.1.8 root-cause fix / Android Settings:** UnifiedPush 3.0.10's
  `tryUseCurrentOrDefaultDistributor` only works when `context is Activity`;
  passing `MailXApplication` made it silently return `false`, so no endpoint
  was requested and the server showed 0 linked devices. Register from Compose
  with `LocalContext.current` (MainActivity), not `app`. Added native Settings
  screen (drawer → Settings): account card/sign out, push status, distributor
  package (saved or installed list), local endpoint, server endpoint count,
  Reconnect push, Choose distributor (`tryUseDefaultDistributor`), Send test,
  quiet-hours editing, enable/disable toggle, setup checklist. Service
  callbacks update `MailXApplication.pushStatus`; `pushRefreshTick` triggers
  settings refresh when a device links. Requires Activity context for
  `pickDistributor` too.
- **M5 polish (live 2026-12-26):** server `user_settings` table +
  `GET/PUT /api/v1/settings` (`signature`, `theme` system/dark/light) and
  `GET /api/v1/contacts?q=&limit=` derived from message history
  (`listContactsForUser`, excludes Trash/Spam and own addresses, ranks by
  frequency; max 5000 recent messages). Web Settings modal saves signature +
  theme (`applyThemePreference` sets `data-theme` and localStorage; tokens.css
  has explicit light/dark overrides alongside prefers-color-scheme). Signature
  is prepended to new/reply/forward composer body; closing a signature-only
  new composer does not create a draft (web and Android guards). Contacts
  autocomplete in To/Cc (web dropdown, Android inline rows, 180ms debounce /
  stale token guard). Keyboard shortcuts j/k move cursor, Enter open, c
  compose, r reply, e archive, / search, Esc back (ignored in inputs; listener
  target guarded with `target instanceof HTMLElement` so synthetic/body events
  don't throw). Multiple accounts: web sidebar dropdown + Add Zoho account
  modal; Android Settings lists accounts with Use switch + Add Zoho account
  (reuses ConnectScreen in addingAccount mode; active account id persisted in
  AppPrefs). PWA: `public/manifest.webmanifest`, icons 192/512/180 (rendered
  from favicon.svg with rsvg-convert), `sw.js` cache `mailx-shell-v2` precaches
  offline shell/icons/manifest and stale-while-revalidates static assets,
  network-only no-store for navigations (never caches mail/API/HTML),
  offline fallback `/offline.html`; manifest content-type fixed in
  `docker/proxy.mjs` (`application/manifest+json`). Responsive ≤920px: ☰ button
  opens sidebar drawer with backdrop, safe-area padding, 40px touch targets,
  overflow check at 390px = no horizontal scroll. Android theme pref persisted
  in AppPrefs and synced from server; MailXTheme(theme).
- **M6 hardening/extras (live 2026-12-26, server 2.0.0):** `api_tokens`
  (`mxp_` + base64url, SHA-256 hash stored, prefix shown; `resolveToken` falls
  back to token lookup and returns a synthetic device Session + `apiToken`;
  revoke returns 401), `templates` CRUD, `snoozes` job table. Snooze route moves
  message via IMAP to Snoozed folder, deletes local row, records source path +
  RFC Message-ID; `SnoozeEngine` (`apps/api/src/mail/snooze.ts`) sweeps every
  60s (started in index.ts when sync enabled), finds message in Snoozed by
  Message-ID (last 200 UIDs), moves back to original folder, marks done and
  triggers sync. Live-verified full cycle: snooze 1 minute → Snoozed folder →
  engine restored to INBOX after due time; test mail cleaned up. Templates UI
  web Settings + compose Insert template; API tokens UI web + Android Settings;
  export/import settings+templates only (no secrets); Android export shares
  JSON via ACTION_SEND. Security headers added via Fastify onSend hook. Health
  version bumped to 2.0.0 (health test + fixture updated). **Pitfall:** session
  `Session` type has no `tokenHash` field; synthetic API-token session must
  omit it. Android M6 = v1.3.0 (id 183, release 183; 8,276,422 bytes, SHA-256
  `cba16ba2...42679142a`, code 10300, 16 JVM tests). Import is web-only.

## Deploy / upgrade

```bash
~/homelab/deploys/egghead/mailx/deploy.sh [tag]
```

Builds the image from `~/.t3/projects/mailx` with the repo `Dockerfile`
(multi-stage node:24-bookworm, compiles better-sqlite3 inside), ships it via
`docker save | gzip | ssh … docker load`, and recreates `mailx` with the env
file and `/data` bind. After a deploy: `docker logs --tail 30 mailx`, check
public health, served asset hash, and sign-in.

To change only the env file: edit `/mnt/user/appdata/mailx/mailx.env`, then
`docker rm -f mailx` and re-run with the same image (`docker inspect -f
'{{.Config.Image}}' mailx` before removing).

## M7 implementation notes (live 2026-12-26)
- Outgoing attachments: raw `POST /api/v1/uploads?filename=&type=` body
  `application/octet-stream` (10 MB/file, max 5, total 20 MB per message),
  staged via `POST /uploads` (app-level content-type parser, route `bodyLimit`
  10 MB+1 KB), stored in `uploads` table and `<dataDir>/uploads/<id>.bin`.
  `/messages/send` and `/drafts` accept `attachments: [{uploadId}]`; uploads
  are owner-scoped, discarded after successful send, and opportunistically
  pruned after 24h (draft saves keep uploads so the draft can be re-saved).
  Draft updates without an `attachments` field preserve attachments from the
  cached local Drafts row. `buildRawMessage` passes nodemailer attachments.
- Pagination: opaque cursor `dateMs:uid` parsed/serialized by
  `parseMessageCursor`/`messageCursorOf`; folder list and search return
  `nextCursor`; folder list keeps legacy `before=<ms>`; search computes real
  `total` via `countSearchMessagesForUser` and filters cursor on `m.date_ms`/
  `m.uid`. Web accumulates extra pages in `folderExtra`/`searchExtra` with a
  "Load more messages" button; Android accumulates into `messages`/
  `searchResults` with `loadMoreAsync` and updates `*NextCursor`.
- M7 UI: template Edit/Use/Delete + Update/Cancel in web Settings and Android
  Settings; Android Data → Import JSON uses OpenDocument and
  `ApiJson.decodeFromString(ImportDataRequest.serializer(), text)` then
  `POST /import` (settings + templates only); composer attachment chips in web
  and native file picker (OpenDocument → raw upload) on Android.
- Live verification M7: upload 380-byte text file → send to self through Zoho
  SMTP with savedToSent → IMAP re-read detail shows attachment 380 bytes →
  download byte-identical; reuse of consumed upload rejected 400; folder
  cursor paging and web Load more (50 → 100 rows) verified; template edit via
  UI updated; browser synthetic File attachment chip appeared + removed.
  Android v1.4.0 built from M7 commit; JVM tests 17/17.

## M8 implementation notes (live 2026-12-27, server 2.2.0)
- Auth throttle: in-memory `AuthRateLimiter` (email bucket `MAILX_AUTH_MAX_ATTEMPTS`
  default 10, IP bucket `MAILX_AUTH_IP_MAX_ATTEMPTS` default 30; window
  `MAILX_AUTH_WINDOW_MS` 15m, lockout `MAILX_AUTH_LOCKOUT_MS` 15m). Login failures
  count both buckets, success resets both; signup counts IP failures; 429
  `rate_limited` + `Retry-After`. Counters reset on API process restart.
  Verified live: 11th bad login for a bogus email → 429 `Retry-After: 900`.
- API tokens: additive columns `api_tokens.scope` (default `full`) and
  `expires_at` (via `ensureColumn`). Create accepts optional `scope`
  (`full|read_only`) and `expiresInDays` (1..365); list/response expose both.
  Expired/revoked → 401. `finish()` in `auth.ts` rejects non-GET/HEAD/OPTIONS
  with a read-only token → 403 `forbidden` "This API token is read-only."
  Verified live: read-only GET `/auth/me` 200, POST `/auth/logout` 403.
- Sessions: `GET /auth/sessions` returns `{sessions:[{...sessionInfo,current}]}`
  for active (not revoked, unexpired) browser/device sessions; `DELETE
  /auth/sessions/:id` revokes another session (current → 400; foreign → 404).
  Web Settings "Signed-in sessions" + Android Settings card list sessions and
  sign out others. Synthetic API-token sessions are not rows here (manage in API
  tokens). Client DTO named `SessionEntryDto` in Kotlin to avoid clashing with
  auth `SessionDto`. Web future expiries use `formatShortDate(Date.parse(...))`
  (relative formatter says "just now" for future dates — fixed).
- Proxy (`docker/proxy.mjs`) adds CSP (`default-src 'self'; script/style allow
  'unsafe-inline'` for TanStack hydration; `object-src 'none'`, `frame-ancestors
  'none'`, etc.), HSTS `max-age=31536000; includeSubDomains` + existing headers
  to every response (including 502 fallback; CSP omitted on `/api/*`). Live
  headers verified on `/`. Health now returns `time` (server clock ISO) —
  contract fixture/test updated; watchdog compares `lastSyncAt` to that because
  Egghead's clock is ~2 min ahead of this VM and Cloudflare's `Date` masked it.
- Backups/monitoring (`~/homelab/backup/offsite_backup.sh` stage 4e): ssh to
  Egghead/Tower runs a remote `sh -s` heredoc that invokes inside the container
  `node --input-type=module -e` with better-sqlite3 `.backup()` (cwd
  `/app/packages/db`) producing `/data/mailx-backup.sqlite`, then tars
  `mailx-backup.sqlite attachments` to stdout (uploads excluded; trap removes
  snapshot file) → restic `--stdin --stdin-filename mailx-data.tar --tag
  mailx-data`. Snapshot `c1d6cdb3` created and restored into scratch: integrity
  ok, 409 messages, 1 account, 1 attachment file; freshness watchdog
  (`~/.hermes/scripts/offsite_backup_freshness.sh`) now alerts if mailx-data
  >48h. Full nightly script not rerun; only stage 4e exercised.
- Uptime Kuma: HTTP monitor id 91 `mail.xeroneon.dev health` in group 87
  (Public HTTPS), URL `https://mail.xeroneon.dev/api/v1/health`, 60s interval,
  accepted `200-299`, notification 1. First beat UP. Added via socket.io over
  SSH forward port 13001 to brion-vps; tunnel killed after.
- Sync watchdog: `~/.hermes/scripts/mailx_watchdog.py` logs in with
  `~/.hermes/secrets/mailx-account.json`, checks each account `lastSyncError`
  and `lastSyncAt` vs `/health.time` (fallback HTTP Date) with limit
  `MAILX_SYNC_MAX_AGE_S` default 900s; silent healthy, else prints ALERT and
  calls `notify_done.sh` (suppressed by `--no-push`). Cron job `mailx-watchdog`
  id `2763b16fe071`, every 15m, no_agent, deliver local, script
  `mailx_watchdog.py` (Python runs .py via interpreter; direct run works).
  Tested healthy silent, stale alert with `MAILX_SYNC_MAX_AGE_S=1` (after
  server-time fix), and bad credentials branch. Host clock skew gotcha fixed
  via health `time`.
- Tests: 94 TS (api 53, others 41), Android JVM 18/18. UI under CSP verified:
  open Settings, sessions list/revoke (test device row removed), create
  read-only 30d token via selects, revoke token. Old browser sessions from
  automated tests remain in the account (user can "Sign out all other
  sessions"); device sessions preserved.

## M9 implementation notes (live 2026-12-27, server 2.3.0)
- Snooze API: `POST /messages/:id/snooze` accepts `{until: ISO}` or `{minutes}`
  (validated future, max 366d; minutes 1..525600). `POST /messages/:id/unsnooze`
  moves a message in role `snooze` back to the job's return path/INBOX, cancels
  the job (`markSnoozeReturned`), deletes local row, syncs. `/snoozes` now
  includes `subject`, `attempts`, `lastError`, `failed`.
- Snooze schema columns: `subject`, `next_attempt_at`, `failed_at` (plus old
  `attempts`, `last_error`). SnoozeEngine options `notifier`, `maxAttempts`
  (default 5), `backoffMs` (60s doubling, cap 30m). Failure increments attempts
  and schedules `next_attempt_at`; at cap `markSnoozeFailed` sets `failed_at`
  and a single `notifySnoozeFailed`. On restore it awaits `onRestored` (index
  syncs the account), resolves the new local id via
  `findMessageIdByRfcIdForUser`, then sends `notifySnoozeReturned` with that
  id for deep-link. PushNotifier methods respect `prefs.enabled`, bypass quiet
  hours, dedupe via `push_deliveries` keys `snooze-return:<job>` /
  `snooze-fail:<job>`.
- Attachment cache: schema `attachments.cached_at`; `replaceAttachments` sets it
  when detail body fetched; `setAttachmentCache` touches on download. New
  `mail/attachment-cache.ts`: `extractAttachmentText` supports text-like MIME /
  extensions + HTML via sanitizeMailHtml+htmlToText (PDF/office not extracted;
  filenames of ALL attachments indexed via empty-text row), 
  `pruneAttachmentCache` expires by `MAILX_ATTACHMENT_CACHE_TTL_DAYS` (30),
  enforces `MAILX_ATTACHMENT_CACHE_MAX_MB` (500) oldest-cached-first, clears
  `stored_path`, and sweeps orphan files >1h old via `attachmentsDir`; runs at
  startup + hourly in index and opportunistically on detail/download.
  Download endpoint re-fetches body if cache missing, matches partId or
  filename/type/size, restores same attachment id path, re-indexes text.
- Attachment text search: new `attachment_texts` + FTS5 `attachment_fts`
  (attachment_id/message_id/user_id unindexed, filename, content_text) + delete
  trigger; cleanup in deleteMessageLocal/clearFolderMessages/drafts. Search
  query builder now ORs message `mail_fts` and `attachment_fts` subqueries by
  user; counts use same WHERE. Search snippet still message snippet.
- Web offline SW v3 (`public/sw.js`, register `?v=3`): caches generic `/` nav
  HTML (SSR shell only), shell assets, API GET network-first in `mailx-api-v3`
  (160 entries, skips sessions/tokens), media in `mailx-media-v3` (attachments
  <=5 MB, 40 entries), PRIVATE caches cleared on successful login/signup/logout
  POST; offline with no cache returns 503 JSON envelope `offline_no_cache`.
  Offline banner wording updated.
- Android offline cache: new pure `data/OfflineCache.kt` JSON file
  (`mailx-offline-cache.json`, 100 summaries/folder, 80 details, 100 detail
  fields include attachments metadata; `search` over summaries + bodies +
  filename); `ApiResult.Err` now carries optional HTTP `status` so `start()`
  clears token only on 401 and otherwise boots from cached me/accounts/folders/
  messages; loadAccounts/loadFolders/loadMessages/openMessage/search fall back
  to cache and set `offlineCacheActive`; successful network loads refresh cache;
  sign-out and new sign-in clear it; MailScreen shows offline banner.
  Attachments themselves still need network on Android; offline search only
  cached content.
- Snooze/UI: web detail has custom datetime-local + "Snooze until" and Return
  now when folder role snooze; Android AlertDialog custom date then time pickers
  and Return now chip; both hide snooze controls on snoozed messages. Web
  future expiry dates still formatted via formatShortDate(Date.parse(...)).
- Tests: API 58 (incl 5 M9: custom until/return-now, retry/backoff/failure
  alert/return event, push payload dedupe+quiet-bypass, attachment text search
  incl HTML/filename/prune/re-fetch, aged expiry); TS total 99. Android JVM 21
  (OfflineCache roundtrip/search/cap 80 + M9 snooze/unsnooze models). Live:
  sent attachment with keyword, search by keyword + filename found it; custom
  `until` +3h → Snoozed; Return now → inbox + jobs empty; 1m snooze auto-returned
  in 84s (log job `snz_a1081ed5…` restored); web offline reload with network
  disabled showed title/sidebar/50 cached rows/offline banner, auth/me 200 from
  cache, and opened cached message body; online restore + logout cleared caches.
- Android v1.6.0 (`android-v1.6.0`, release id 189, asset 170, 8,325,574 B,
  SHA-256 `bd4b8ae7723e706ef891c51b61839eb80ee1e00f7fe9fa64ede2735562ee0e65`,
  versionCode 10600, 21/21 JVM), anonymous download verified. Physical-device
  offline/date-picker manual checks remain; web media cache wiring not live-drilled.

## M10 implementation notes (live 2026-12-27, server 2.4.0)

- **Server 2.4.0:** new routes `routes/folders.ts` (`POST /api/v1/folders` creates
  an IMAP folder), `routes/filters.ts` (CRUD `/api/v1/filters`, first-match rule
  engine applied to newly synced INBOX mail in `mail/filters.ts`),
  `routes/scheduled.ts` (list/cancel/retry `/api/v1/scheduled-sends` + worker in
  `mail/scheduled.ts` delivering stored raw MIME at `scheduledFor`),
  `routes/import-mail.ts` (`POST /api/v1/import/mail`, parses uploaded mbox/eml
  via `mail/mbox.ts`, appends to INBOX, max 500 messages / 10 MB), and
  `routes/mfa.ts` (TOTP setup/enable/disable/status + WebAuthn passkey
  register/login/list/delete + recovery codes). DB schema extended with
  `mail_filters`, `scheduled_sends`, `user_totp`, `recovery_codes`,
  `webauthn_credentials`, `webauthn_challenges`; `messages` gains `body_html`.
  `POST /messages/send` accepts `html` (sanitized; `cid:` only for inline
  images), `attachments [{uploadId, contentId}]`, and exactly one of
  `scheduledAt` / `undoSeconds`. Queued response now echoes `undoSeconds` so
  clients don't rely on device clocks for undo-point timing.
- **Web:** rich composer toggle (`contenteditable` + toolbar, inline image
  upload label, plain-text fallback, scheduling input); Settings sections for
  Filters (criteria + move/trash/read/star actions, pause/delete), Scheduled
  sends (cancel pending / retry failed), Security (TOTP setup/confirm/disable +
  recovery codes, passkey add/remove), and Data → Import mail (.mbox/.eml) next
  to Import JSON; sidebar `+ New folder` inline form; `mx-undo-notice` banner
  with Undo on 5s queued sends. No service worker cache version change (v3).
- **Clock-skew issue (fixed 2026-12-27):** Tower/Egghead system clock was ~4
  minutes fast because `/etc/ntp.conf.orig` had no upstream servers and ntpd
  had been running since Dec 2 (association stuck `.INIT.`). Fixed by setting
  `/boot/config/ident.cfg` `NTP_SERVER1–4` to `time.google.com`,
  `time.cloudflare.com`, `0.pool.ntp.org`, `1.pool.ntp.org` (backup
  `/boot/config/ident.cfg.bak-20261227`) and running
  `/etc/rc.d/rc.ntpd restart`; ntpd stepped the clock and is now synchronized
  (`ntpq -p` shows reachable stratum-2 peers, offset a few ms). Config
  survives reboot because Unraid regenerates `/etc/ntp.conf` from
  `ident.cfg`. MailX handling that remains useful regardless:
  (1) TOTP window was temporarily widened to ±10 steps during the outage;
  restored to standard ±1 step with `lastUsedStep` replay protection once the
  clock was corrected. 2FA enrollment does not consume the step.
  (2) Undo-send now keys off server-echoed `undoSeconds` rather than
  `scheduledFor - Date.now()`, so a skewed phone clock can never hide the Undo
  bar.
  (3) Scheduled-send validation compares `scheduledAt` to server time; now
  aligned with real time, so scheduling a few minutes ahead works normally.
- **Live verification:** 2FA setup → enable → no-code login 401
  `two_factor_required` → code login 200 → disable 200 (`totpEnabled=false`,
  recovery codes 0); filters create/pause/delete; rich send with inline PNG
  rendered sanitized HTML with `/api/v1/attachments/<id>` URL, no `cid:`/script,
  image GET 200 `image/png` 68 B; mbox 2-message import imported 2, both in
  INBOX; undo queued + DELETE cancelled and message absent after window;
  scheduled send queued and delivered; all `[M10 live]`/`[M10 UI]` test mail,
  filter, scheduled rows, passkey, and 2FA state cleaned (mfa false,
  0 passkeys, 0 scheduled test rows). Browser: Settings sections rendered;
  passkey registered with CDP virtual authenticator, login with passkey
  succeeded, `lastUsedAt` updated, passkey removed; undo bar showed
  “Sending … Undo” and Undo produced “Send cancelled — message was not
  delivered.”
- **Tests:** `pnpm check` green; TS 107 total — api 66 (incl 5 M10 + 8
  `m10.test.ts`), contract 16, core 16, db 5, web 4. Android JVM 22/22
  (`ApiModelsTest` 9 incl M10 2FA fields).
- **Android v1.7.0** (`android-v1.7.0`, release id 193, asset 173, 8,325,574 B,
  SHA-256 `eb4ca687fbbb81b7e7fdd50242e08be8965333af67761154d38feb8fa7addeed`,
  versionCode 10700, 22/22 JVM, cert unchanged) — TOTP/recovery-code login fields
  + `ApiResult.Err.code` handling for `two_factor_required`. Remaining Android
  M10 power UI (folders/filters/rich compose/scheduled/import/passkey login) is
  optional mobile parity follow-up; server APIs are live.
- **Signing pitfall:** `~/.secrets/xeroneon-mailx-android-signing.env` has no
  `export` lines; use `set -a; source …; set +a` before Gradle or you silently
  get an unsigned APK.
- **Release-repo pitfall:** Forgejo upload must target `xeroneon/mailx-releases`
  (origin repo is `xeroneon/mailx`; accidentally posting there created release
  192, deleted before publishing 193 in the releases repo). Asset anonymous
  download verified 200 with matching SHA.

## Server 2.4.1 — notify for Zoho-sorted folders (live 2026-12-27)

- **Problem:** Gmail auto-forwarding (`andrewvasquez0113@gmail.com` →
  `xeroneon@xeroneon.dev`, `Return-Path: andrewvasquez0113+caf_=...@gmail.com`)
  works, but Zoho files forwarded mail server-side into `Notification` /
  `Newsletter` rather than `INBOX`. The sync engine only emitted new-mail
  events for `role === 'inbox'`, so those emails arrived silently and never
  showed in the default INBOX view.
- **Fix:** `isNotifiableFolderRole()` in `packages/core/src/mail.ts` treats
  `inbox`, `notification`, `newsletter` and `other` (custom folders) as
  notifiable; `sent`, `drafts`, `trash`, `spam`, `snooze`, `archive` and
  `templates` stay silent. Existing folder cursors prevent backlog pushes.
- **Web deep link:** `/?message=<id>` (the push payload URL) now opens that
  message in `AppShell` and strips the query string.
- **Tests:** `apps/api/test/mail.test.ts` asserts Notification incremental mail
  emits a new-mail event while Sent never does.

## M11 — ContactsX contacts integration (live 2026-12-29, server 2.4.1)

- **Feature:** compose To/Cc autocomplete merges mail-history contacts with
  ContactsX contacts (ContactsX-only entries come back with `count: 0`); the
  reader has an **Add to ContactsX** button next to Star/Mark read that calls
  `POST /api/v1/contacts/quick` (idempotent by email/phone) on ContactsX.
- **Server API:**
  - `GET /api/v1/contacts?q=&limit=` — history + ContactsX, deduped by email,
    ranked by match specificity then history count, capped at `limit` (≤25).
    ContactsX failures are swallowed so autocomplete still works from history.
  - `POST /api/v1/contacts/add` `{email, name?}` — validates email, requires
    the ContactsX client, returns `{contact, created}`; 503 when unconfigured,
    502 `upstream_error` when ContactsX rejects.
- **Config (in `/mnt/user/appdata/mailx/mailx.env`, 0600):**
  `MAILX_CONTACTSX_URL=https://contacts.xeroneon.dev`,
  `MAILX_CONTACTSX_TOKEN=<cxs_ write token>` (token value is in
  `~/.hermes/secrets/mailx-contactsx.json`; ContactsX Settings → API tokens
  shows the token row `MailX` scope `write` and can revoke it),
  `MAILX_CONTACTSX_TIMEOUT_MS=3500`. Client lives in
  `apps/api/src/contactsx.ts`; injectable `contactsxFetch` in `buildApp` for
  tests.
  - Usage ranking (commit `efb6327`, image `mailx:egghead20261228-1926`):
    ContactsX items now carry their `useCount` from ContactsX and are merged
    with mail-history counts; `POST /api/v1/contacts/used` `{email}` calls
    ContactsX `POST /api/v1/contacts/touch` and the web compose UI reports each
    picked recipient. Live verified: picking `phase3.qa.contact@example.org`
    incremented ContactsX `useCount` to 2 and MailX `GET /contacts?q=Shared
    Phase3` returned count 2.
- **Live verification:** MailX login → `GET /contacts?q=Ashton` returned the
  ContactsX contact `Ashton Simmons <ashton.simmons@rouseproperties.com>`
  (count 0); `POST /contacts/add` with a QA email returned `created: true`
  then `created: false` on retry; QA contact deleted/purged in ContactsX.
  `pnpm check` green: 71 TS tests (new `apps/api/test/contactsx.test.ts`).
- **Image:** `mailx:egghead20261228-1826`; code commit `f1c8952` (also commits
  the pending 2.4.1 notify-folder fix).

## Server 2.5.0 — instant mail caching (live 2026-12-29, Android v1.11.0)

- **Problem:** every first open of a message blocked on a Zoho IMAP
  `BODY.PEEK[]` fetch (~0.7–0.9 s per cold message), and the web/Android
  clients showed loading bars on each open and after reload.
- **Server:** new `apps/api/src/mail/body-cache.ts` `MessageBodyService` owns
  fetch+store+attachment-cache pruning. Sync completion (`SyncEngine` `onSynced` wired in
  `index.ts`) queues `prefetchAccount(accountId)`, which takes the newest
  uncached bodies inbox-first (`listMessagesNeedingBody`, skipping
  trash/spam/templates) capped by `MAILX_BODY_PREFETCH_LIMIT` (default 30,
  0 disables) and fetches in chunks of 10 over one IMAP connection using new
  `ImapflowGateway.fetchBodies` (`{uid: true, source: true}`). Concurrent
  on-demand opens share the same in-flight promise, so a message is never
  fetched twice. GET `/api/v1/messages/:id` still returns immediately for
  cached bodies.
- **Web:** `query-persist.ts` persists the TanStack Query cache
  (me/settings/accounts/folders/messages/message/thread) to localStorage
  `mailx.query-cache.v1`, hydrated after mount in `__root.tsx`, cleared on
  logout and 401. `message`/`thread` staleTime 5 min/gcTime 30 min; message
  rows prefetch detail+thread after 90 ms hover/focus; the reader shows a
  subject/meta shell from the list summary while the body loads. Derived
  `activeFolderId` avoids the inbox-render effect delay. SW caches bumped to
  v7 (`/sw.js?v=7`).
- **Android v1.11.0:** `openMessage` paints `offlineCache.getDetail` immediately
  with no top progress bar, refreshes in the background, moves thread fetch
  and mark-read off the paint path, and guards stale responses with
  `openRequestSeq`/`pendingOpenId`. `loadMessages` paints cached folder pages
  and `prefetchDetails` warms top 6 details. `start()` shows cached me+mailbox
  before `/auth/me` returns.
- **Verified live:** container `mailx:egghead20261229-cache2`; health reports
  `2.5.0`. After boot 30 bodies were prefetched within ~15 s with no prefetch
  errors; first-page opens dropped from ~0.7–0.9 s to ~0.10–0.12 s. Headless
  browser: full reader body present 50 ms after click (cached), 50 list rows +
  no splash 550 ms after reload, `mailx.query-cache.v1` persisted (~38 KB).
- **Android v1.11.0** (`android-v1.11.0`, release id 248, asset id 220;
  8,831,702 bytes; SHA-256
  `71c2f9d952601b28d78fe22af3ccb19664d0219443e9aa5f572fcf7baac27238`;
  versionCode 11100; 22/22 JVM tests; cert `36a0f083…738b1d`) published at
  `https://git.xeroneon.dev/xeroneon/mailx-releases/releases/tag/android-v1.11.0`
  (source `3a8f2e9`, worktree `~/mailx-v1.11.0-wk`). Verified on the
  `mailx-test` emulator: login showed the 189-message inbox, tapping a read
  message rendered the full reader body (no loading bar) within the first UI
  dump (~1 s including dump overhead).
- **Tests:** `pnpm check` green — 74 TS tests (new
  `apps/api/test/body-cache.test.ts` batching + in-flight dedupe).

## First-run / clean-slate bootstrap (if ever rebuilding)

1. Start the container with a fresh `/data` and `MAILX_ALLOW_SIGNUP=true`.
2. `POST /api/v1/auth/signup` for the owner account; keep the `mx_session`
   cookie.
3. `POST /api/v1/accounts` with `{email, password}` where password is a Zoho
   **app-specific password** — the server verifies IMAP and starts sync.
4. Verify folders/messages (`GET /api/v1/accounts/:id/folders`,
   `/api/v1/folders/:id/messages`, open a message with `GET /api/v1/messages/:id`).
5. Set `MAILX_ALLOW_SIGNUP=false` in `mailx.env` and recreate the container.

## Smoke checks (no live data)

- `pnpm check` (lint, typecheck, build, all package tests).
- Web local SSR: from `apps/web` run
  `PORT=3199 ./node_modules/.bin/srvx --prod -s ../client dist/server/server.js`
  and curl `/` for 200 + stylesheet links + `<title>MailX</title>`.
- Android: `flock /tmp/orb-gradle.lock ./gradlew --no-daemon :app:assembleDebug
  :app:testDebugUnitTest` in `apps/android`.
