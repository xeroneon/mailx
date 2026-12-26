# MailX — your own Zoho Mail client (web + native Android)

<img src="assets/icon.svg" width="64" height="64" alt="MailX">

A self-hosted mail client for your **Zoho Mail** mailbox: a fast web app and a
native Android app, backed by a MailX server that syncs Zoho over IMAP/SMTP
into a local indexed store. No Big Tech mail UI, no Google push.

**Status: M2 — live at [mail.xeroneon.dev](https://mail.xeroneon.dev).**
Connect your Zoho Mail account with an app-specific password, and MailX syncs
every folder (INBOX, Notification, Newsletter, Spam, Archive, Snoozed, Sent,
Drafts, Templates, Trash) over IMAP with `BODY.PEEK`. Web + Android share the
same API: folder sidebar with counts, message list, and a reader with
sanitized HTML and attachment downloads. **M2 (complete):** compose, reply /
reply-all / forward over Zoho SMTP, sent copies in Sent, replied messages
threaded with `In-Reply-To`/`References`, a conversation view, and drafts
saved/replaced/deleted in Zoho Drafts. Search and organization are M3. Signed APK:
[`mailx-native-v1.1.5.apk`](https://git.xeroneon.dev/xeroneon/mailx-releases)
(Obtainium source: `https://git.xeroneon.dev/xeroneon/mailx-releases`).

## What's here

- **`apps/api`** — Fastify 5 + better-sqlite3. `GET /api/v1/health`,
  `POST /api/v1/auth/{signup,login,logout}`, `GET /api/v1/auth/me`. Cookie
  `mx_session` for web (HttpOnly, SameSite=Lax, Origin CSRF check) and
  `Authorization: Bearer mxs_…` device sessions for Android.
- **`apps/web`** — TanStack Start + React 19 + Router + Query, Linear-ish dark
  surfaces from `@mailx/ui` `--mx-*` tokens. Sign in, connect Zoho, folder
  sidebar with unread/total counts, paginated message list, sanitized HTML
  reader with attachments, mark read/unread, mobile folder selector.
- **`apps/android`** — native Kotlin/Compose client (`dev.xeroneon.mailx`,
  minSdk 26, compile/target 36): sign-in with masked password + eye toggle,
  revocable device bearer token in EncryptedSharedPreferences, connect Zoho
  screen, folder selector, message list + reader, compose and reply/reply-all/
  forward with the conversation view and a card-based full-screen reader;
  system Back returns from message/drawer/composer; closing the composer
  auto-saves drafts. Signed releases go to
  Forgejo `xeroneon/mailx-releases`; v1.1.5 is the latest release there.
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
  specifics, data model, API, milestone ladder (M0 → M6).
- [docs/DEPLOY.md](docs/DEPLOY.md) — live deploy notes (written at M1).
- [docs/build-apk.md](docs/build-apk.md) — Android signed release procedure.
- [docs/LOGO.md](docs/LOGO.md) — MailX mark geometry and asset generation.

## License

AGPL-3.0. See [LICENSE](LICENSE). Security: see [SECURITY.md](SECURITY.md).
