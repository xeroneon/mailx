/**
 * MailX SQLite schema (docs/PLAN.md §2 "Data model"). DDL is additive and
 * idempotent: it runs on every boot and must never drop or rewrite existing
 * rows. New columns are added to CREATE TABLE and guarded with PRAGMA
 * table_info + ALTER when they land (sqlite-schema-migrations skill).
 */
export const SCHEMA_SQL: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    status TEXT NOT NULL DEFAULT 'active',
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    device_name TEXT,
    created_at INTEGER NOT NULL,
    last_used_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    revoked_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
  // Mailbox connection: the Zoho app password is a server-side secret, never
  // returned to clients (docs/PLAN.md D2).
  `CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider TEXT NOT NULL DEFAULT 'zoho',
    email TEXT NOT NULL,
    display_name TEXT NOT NULL DEFAULT '',
    imap_host TEXT NOT NULL,
    imap_port INTEGER NOT NULL,
    imap_secure INTEGER NOT NULL DEFAULT 1,
    smtp_host TEXT NOT NULL,
    smtp_port INTEGER NOT NULL,
    smtp_secure INTEGER NOT NULL DEFAULT 0,
    username TEXT NOT NULL,
    password TEXT NOT NULL,
    last_sync_at INTEGER,
    last_sync_error TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE(user_id, email)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_accounts_user ON accounts(user_id)`,
  `CREATE TABLE IF NOT EXISTS folders (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    path TEXT NOT NULL,
    delimiter TEXT NOT NULL DEFAULT '/',
    role TEXT NOT NULL DEFAULT 'other',
    special_use TEXT,
    uid_validity INTEGER,
    uid_next INTEGER,
    unread_count INTEGER NOT NULL DEFAULT 0,
    total_count INTEGER NOT NULL DEFAULT 0,
    last_synced_at INTEGER,
    sort_order INTEGER NOT NULL DEFAULT 0,
    UNIQUE(account_id, path)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_folders_account ON folders(account_id, sort_order)`,
  `CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
    uid INTEGER NOT NULL,
    message_id TEXT,
    thread_id TEXT,
    references_json TEXT NOT NULL DEFAULT '[]',
    in_reply_to TEXT,
    subject TEXT NOT NULL DEFAULT '',
    from_json TEXT NOT NULL DEFAULT '[]',
    to_json TEXT NOT NULL DEFAULT '[]',
    cc_json TEXT NOT NULL DEFAULT '[]',
    date_ms INTEGER NOT NULL,
    internal_date_ms INTEGER,
    size_bytes INTEGER NOT NULL DEFAULT 0,
    flags_json TEXT NOT NULL DEFAULT '[]',
    seen INTEGER NOT NULL DEFAULT 0,
    starred INTEGER NOT NULL DEFAULT 0,
    flagged INTEGER NOT NULL DEFAULT 0,
    answered INTEGER NOT NULL DEFAULT 0,
    has_attachments INTEGER NOT NULL DEFAULT 0,
    snippet TEXT NOT NULL DEFAULT '',
    body_text TEXT,
    body_html TEXT,
    raw_headers TEXT,
    fetched_body_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE(folder_id, uid)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_messages_folder_date ON messages(folder_id, date_ms DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_messages_account ON messages(account_id)`,
  `CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages(account_id, thread_id)`,
  `CREATE TABLE IF NOT EXISTS attachments (
    id TEXT PRIMARY KEY,
    message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
    size_bytes INTEGER NOT NULL DEFAULT 0,
    content_id TEXT,
    part_id TEXT,
    stored_path TEXT,
    cached_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS idx_attachments_message ON attachments(message_id)`,
  // Standalone FTS5 index; rows are written by indexMessage() alongside the
  // message insert/update (docs/PLAN.md invariants: local search, not IMAP SEARCH).
  `CREATE VIRTUAL TABLE IF NOT EXISTS mail_fts USING fts5(
    message_id UNINDEXED,
    user_id UNINDEXED,
    subject,
    from_text,
    to_text,
    snippet,
    body_text,
    tokenize = 'unicode61'
  )`,
  // M9: attachment text index + cache metadata. Extracted text survives binary
  // cache pruning so search still finds messages by attachment contents.
  `CREATE TABLE IF NOT EXISTS attachment_texts (
    attachment_id TEXT PRIMARY KEY REFERENCES attachments(id) ON DELETE CASCADE,
    message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    filename TEXT NOT NULL DEFAULT '',
    content_text TEXT NOT NULL DEFAULT '',
    indexed_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_attachment_texts_message ON attachment_texts(message_id)`,
  `CREATE INDEX IF NOT EXISTS idx_attachment_texts_user ON attachment_texts(user_id)`,
  `CREATE VIRTUAL TABLE IF NOT EXISTS attachment_fts USING fts5(
    attachment_id UNINDEXED,
    message_id UNINDEXED,
    user_id UNINDEXED,
    filename,
    content_text,
    tokenize = 'unicode61'
  )`,
  `CREATE TRIGGER IF NOT EXISTS attachment_texts_fts_delete
     AFTER DELETE ON attachment_texts BEGIN
       DELETE FROM attachment_fts WHERE attachment_id = old.attachment_id;
     END`,
  // M4: UnifiedPush endpoints registered by Android distributors (one row per
  // app instance), per-user notification preferences and delivery dedupe.
  `CREATE TABLE IF NOT EXISTS push_endpoints (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL,
    instance TEXT NOT NULL,
    device_name TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE(user_id, instance)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_push_endpoints_user ON push_endpoints(user_id)`,
  `CREATE TABLE IF NOT EXISTS notification_prefs (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    enabled INTEGER NOT NULL DEFAULT 1,
    quiet_start TEXT NOT NULL DEFAULT '22:00',
    quiet_end TEXT NOT NULL DEFAULT '07:00',
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS push_deliveries (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    endpoint_id TEXT NOT NULL REFERENCES push_endpoints(id) ON DELETE CASCADE,
    message_id TEXT NOT NULL,
    sent_at INTEGER NOT NULL,
    ok INTEGER NOT NULL DEFAULT 1,
    UNIQUE(endpoint_id, message_id)
  )`,
  // M5: per-user client preferences (signature, theme) and contacts are
  // derived from message history on demand (no extra contacts table).
  `CREATE TABLE IF NOT EXISTS user_settings (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    signature TEXT NOT NULL DEFAULT '',
    theme TEXT NOT NULL DEFAULT 'system',
    updated_at INTEGER NOT NULL
  )`,
  // M6: personal API tokens (hashed), reusable message templates and snooze
  // jobs restored by the background snooze sweeper.
  `CREATE TABLE IF NOT EXISTS api_tokens (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    prefix TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    scope TEXT NOT NULL DEFAULT 'full',
    created_at INTEGER NOT NULL,
    last_used_at INTEGER,
    expires_at INTEGER,
    revoked_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS idx_api_tokens_user ON api_tokens(user_id)`,
  `CREATE TABLE IF NOT EXISTS templates (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_templates_user ON templates(user_id, name)`,
  `CREATE TABLE IF NOT EXISTS snoozes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    message_id TEXT NOT NULL,
    rfc_message_id TEXT NOT NULL,
    return_path TEXT NOT NULL DEFAULT 'INBOX',
    subject TEXT NOT NULL DEFAULT '',
    snooze_until INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    done_at INTEGER,
    attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    next_attempt_at INTEGER,
    failed_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS idx_snoozes_due ON snoozes(done_at, snooze_until)`,
  `CREATE INDEX IF NOT EXISTS idx_snoozes_user ON snoozes(user_id, done_at)`,
  // M7: staged outgoing attachments (uploaded before send/draft, cleaned up
  // after 24h; contents live under <dataDir>/uploads/<id>.bin).
  `CREATE TABLE IF NOT EXISTS uploads (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    content_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    stored_path TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_uploads_user ON uploads(user_id, created_at)`,
  // M10: server-side filters/auto-sort rules applied to newly synced INBOX mail.
  `CREATE TABLE IF NOT EXISTS mail_filters (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    account_id TEXT REFERENCES accounts(id) ON DELETE CASCADE,
    name TEXT NOT NULL DEFAULT '',
    from_contains TEXT NOT NULL DEFAULT '',
    subject_contains TEXT NOT NULL DEFAULT '',
    action_move_to_path TEXT,
    action_mark_read INTEGER NOT NULL DEFAULT 0,
    action_star INTEGER NOT NULL DEFAULT 0,
    action_trash INTEGER NOT NULL DEFAULT 0,
    enabled INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_mail_filters_user ON mail_filters(user_id, enabled)`,
  // M10: delayed/queued outgoing mail (undo-send + scheduled send).
  `CREATE TABLE IF NOT EXISTS scheduled_sends (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    raw_path TEXT NOT NULL,
    recipients_json TEXT NOT NULL DEFAULT '[]',
    subject TEXT NOT NULL DEFAULT '',
    scheduled_for INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    sent_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS idx_scheduled_sends_due ON scheduled_sends(status, scheduled_for)`,
  `CREATE INDEX IF NOT EXISTS idx_scheduled_sends_user ON scheduled_sends(user_id, created_at DESC)`,
  // M10: TOTP two-factor, one-time recovery codes and WebAuthn passkeys.
  `CREATE TABLE IF NOT EXISTS user_totp (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    secret TEXT NOT NULL,
    enabled_at INTEGER,
    last_used_step INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS recovery_codes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash TEXT NOT NULL,
    used_at INTEGER,
    created_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_recovery_codes_user ON recovery_codes(user_id)`,
  `CREATE TABLE IF NOT EXISTS webauthn_credentials (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    credential_id TEXT NOT NULL UNIQUE,
    public_key TEXT NOT NULL,
    counter INTEGER NOT NULL DEFAULT 0,
    transports TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    last_used_at INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS idx_webauthn_credentials_user ON webauthn_credentials(user_id)`,
  `CREATE TABLE IF NOT EXISTS webauthn_challenges (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    email TEXT,
    kind TEXT NOT NULL,
    challenge TEXT NOT NULL,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  )`,
]
