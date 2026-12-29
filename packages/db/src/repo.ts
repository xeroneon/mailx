/**
 * Data-access helpers for MailX (docs/PLAN.md §2). Rows are mapped to
 * camelCase objects here so API/web code never touches column names.
 */
import type { FolderRole, MailAddress } from '@mailx/core'
import type { Db } from './db.ts'

export type UserRole = 'admin' | 'user'
export type UserStatus = 'active' | 'disabled'
export type SessionKind = 'browser' | 'device'

export type User = {
  id: string
  email: string
  displayName: string
  passwordHash: string
  role: UserRole
  status: UserStatus
  createdAt: number
}

export type Session = {
  id: string
  userId: string
  kind: SessionKind
  deviceName: string | null
  createdAt: number
  lastUsedAt: number
  expiresAt: number
  revokedAt: number | null
}

export type MailAccount = {
  id: string
  userId: string
  provider: 'zoho'
  email: string
  displayName: string
  imapHost: string
  imapPort: number
  imapSecure: boolean
  smtpHost: string
  smtpPort: number
  smtpSecure: boolean
  username: string
  /** Server-side secret; never serialized to a client. */
  password: string
  lastSyncAt: number | null
  lastSyncError: string | null
  createdAt: number
  updatedAt: number
}

export type Folder = {
  id: string
  accountId: string
  name: string
  path: string
  delimiter: string
  role: FolderRole
  specialUse: string | null
  uidValidity: number | null
  uidNext: number | null
  unreadCount: number
  totalCount: number
  lastSyncedAt: number | null
  sortOrder: number
}

export type Message = {
  id: string
  accountId: string
  folderId: string
  uid: number
  messageId: string | null
  threadId: string | null
  references: string[]
  inReplyTo: string | null
  subject: string
  from: MailAddress[]
  to: MailAddress[]
  cc: MailAddress[]
  dateMs: number
  internalDateMs: number | null
  sizeBytes: number
  flags: string[]
  seen: boolean
  starred: boolean
  flagged: boolean
  answered: boolean
  hasAttachments: boolean
  snippet: string
  bodyText: string | null
  bodyHtml: string | null
  fetchedBodyAt: number | null
  createdAt: number
  updatedAt: number
}

type UserRow = {
  id: string
  email: string
  display_name: string
  password_hash: string
  role: UserRole
  status: UserStatus
  created_at: number
}
type SessionRow = {
  id: string
  token_hash: string
  user_id: string
  kind: SessionKind
  device_name: string | null
  created_at: number
  last_used_at: number
  expires_at: number
  revoked_at: number | null
}
type AccountRow = {
  id: string
  user_id: string
  provider: 'zoho'
  email: string
  display_name: string
  imap_host: string
  imap_port: number
  imap_secure: number
  smtp_host: string
  smtp_port: number
  smtp_secure: number
  username: string
  password: string
  last_sync_at: number | null
  last_sync_error: string | null
  created_at: number
  updated_at: number
}
type FolderRow = {
  id: string
  account_id: string
  name: string
  path: string
  delimiter: string
  role: FolderRole
  special_use: string | null
  uid_validity: number | null
  uid_next: number | null
  unread_count: number
  total_count: number
  last_synced_at: number | null
  sort_order: number
}
type MessageRow = {
  id: string
  account_id: string
  folder_id: string
  uid: number
  message_id: string | null
  thread_id: string | null
  references_json: string
  in_reply_to: string | null
  subject: string
  from_json: string
  to_json: string
  cc_json: string
  date_ms: number
  internal_date_ms: number | null
  size_bytes: number
  flags_json: string
  seen: number
  starred: number
  flagged: number
  answered: number
  has_attachments: number
  snippet: string
  body_text: string | null
  body_html: string | null
  fetched_body_at: number | null
  created_at: number
  updated_at: number
}

function toUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    passwordHash: row.password_hash,
    role: row.role,
    status: row.status,
    createdAt: row.created_at,
  }
}

function toSession(row: SessionRow): Session {
  return {
    id: row.id,
    userId: row.user_id,
    kind: row.kind,
    deviceName: row.device_name,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
  }
}

function toAccount(row: AccountRow): MailAccount {
  return {
    id: row.id,
    userId: row.user_id,
    provider: row.provider,
    email: row.email,
    displayName: row.display_name,
    imapHost: row.imap_host,
    imapPort: row.imap_port,
    imapSecure: row.imap_secure === 1,
    smtpHost: row.smtp_host,
    smtpPort: row.smtp_port,
    smtpSecure: row.smtp_secure === 1,
    username: row.username,
    password: row.password,
    lastSyncAt: row.last_sync_at,
    lastSyncError: row.last_sync_error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export type Attachment = {
  id: string
  messageId: string
  filename: string
  contentType: string
  sizeBytes: number
  contentId: string | null
  partId: string | null
  storedPath: string | null
  cachedAt: number | null
}

type AttachmentRow = {
  id: string
  message_id: string
  filename: string
  content_type: string
  size_bytes: number
  content_id: string | null
  part_id: string | null
  stored_path: string | null
  cached_at: number | null
}

function toAttachment(row: AttachmentRow): Attachment {
  return {
    id: row.id,
    messageId: row.message_id,
    filename: row.filename,
    contentType: row.content_type,
    sizeBytes: row.size_bytes,
    contentId: row.content_id,
    partId: row.part_id,
    storedPath: row.stored_path,
    cachedAt: row.cached_at ?? null,
  }
}

function toFolder(row: FolderRow): Folder {
  return {
    id: row.id,
    accountId: row.account_id,
    name: row.name,
    path: row.path,
    delimiter: row.delimiter,
    role: row.role,
    specialUse: row.special_use,
    uidValidity: row.uid_validity,
    uidNext: row.uid_next,
    unreadCount: row.unread_count,
    totalCount: row.total_count,
    lastSyncedAt: row.last_synced_at,
    sortOrder: row.sort_order,
  }
}

function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function toMessage(row: MessageRow): Message {
  return {
    id: row.id,
    accountId: row.account_id,
    folderId: row.folder_id,
    uid: row.uid,
    messageId: row.message_id,
    threadId: row.thread_id,
    references: parseJson<string[]>(row.references_json, []),
    inReplyTo: row.in_reply_to,
    subject: row.subject,
    from: parseJson<MailAddress[]>(row.from_json, []),
    to: parseJson<MailAddress[]>(row.to_json, []),
    cc: parseJson<MailAddress[]>(row.cc_json, []),
    dateMs: row.date_ms,
    internalDateMs: row.internal_date_ms,
    sizeBytes: row.size_bytes,
    flags: parseJson<string[]>(row.flags_json, []),
    seen: row.seen === 1,
    starred: row.starred === 1,
    flagged: row.flagged === 1,
    answered: row.answered === 1,
    hasAttachments: row.has_attachments === 1,
    snippet: row.snippet,
    bodyText: row.body_text,
    bodyHtml: row.body_html,
    fetchedBodyAt: row.fetched_body_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

// ── Users ────────────────────────────────────────────────────────────────────
export function countUsers(db: Db): number {
  const row = db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }
  return row.n
}

export function findUserByEmail(db: Db, email: string): User | undefined {
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined
  return row ? toUser(row) : undefined
}

export function getUser(db: Db, id: string): User | undefined {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined
  return row ? toUser(row) : undefined
}

export function createUser(
  db: Db,
  input: {
    id: string
    email: string
    displayName: string
    passwordHash: string
    role?: UserRole
    createdAt: number
  },
): User {
  db.prepare(
    `INSERT INTO users (id, email, display_name, password_hash, role, status, created_at)
     VALUES (@id, @email, @displayName, @passwordHash, @role, 'active', @createdAt)`,
  ).run({
    id: input.id,
    email: input.email,
    displayName: input.displayName,
    passwordHash: input.passwordHash,
    role: input.role ?? (countUsers(db) === 0 ? 'admin' : 'user'),
    createdAt: input.createdAt,
  })
  return getUser(db, input.id) as User
}

// ── Sessions ─────────────────────────────────────────────────────────────────
export function createSession(
  db: Db,
  input: {
    id: string
    userId: string
    tokenHash: string
    kind: SessionKind
    deviceName?: string | null
    createdAt: number
    expiresAt: number
  },
): Session {
  db.prepare(
    `INSERT INTO sessions
       (id, token_hash, user_id, kind, device_name, created_at, last_used_at, expires_at)
     VALUES (@id, @tokenHash, @userId, @kind, @deviceName, @createdAt, @createdAt, @expiresAt)`,
  ).run({
    id: input.id,
    tokenHash: input.tokenHash,
    userId: input.userId,
    kind: input.kind,
    deviceName: input.kind === 'device' ? (input.deviceName ?? null) : null,
    createdAt: input.createdAt,
    expiresAt: input.expiresAt,
  })
  const row = db.prepare('SELECT * FROM sessions WHERE id = ?').get(input.id) as SessionRow
  return toSession(row)
}

export function findSessionWithUserByTokenHash(
  db: Db,
  tokenHash: string,
): { session: Session; user: User } | undefined {
  const row = db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(tokenHash) as
    | SessionRow
    | undefined
  if (!row) return undefined
  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(row.user_id) as
    | UserRow
    | undefined
  if (!userRow) return undefined
  return { session: toSession(row), user: toUser(userRow) }
}

export function touchSession(db: Db, sessionId: string, nowMs: number, expiresAt: number): void {
  db.prepare('UPDATE sessions SET last_used_at = ?, expires_at = ? WHERE id = ?').run(
    nowMs,
    expiresAt,
    sessionId,
  )
}

export function revokeSessionForUser(
  db: Db,
  sessionId: string,
  userId: string,
  nowMs: number,
): number {
  const result = db
    .prepare('UPDATE sessions SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL')
    .run(nowMs, sessionId, userId)
  return result.changes
}

/** Active (unrevoked, unexpired) sessions for the session-management UI (M8). */
export function listSessionsForUser(db: Db, userId: string, nowMs: number): Session[] {
  const rows = db
    .prepare(
      `SELECT * FROM sessions
       WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?
       ORDER BY last_used_at DESC, created_at DESC`,
    )
    .all(userId, nowMs) as SessionRow[]
  return rows.map(toSession)
}

// ── Mail accounts ────────────────────────────────────────────────────────────
export function createAccount(
  db: Db,
  input: {
    id: string
    userId: string
    email: string
    displayName: string
    imapHost: string
    imapPort: number
    imapSecure?: boolean
    smtpHost: string
    smtpPort: number
    smtpSecure?: boolean
    username: string
    password: string
    now: number
  },
): MailAccount {
  db.prepare(
    `INSERT INTO accounts
       (id, user_id, provider, email, display_name, imap_host, imap_port, imap_secure,
        smtp_host, smtp_port, smtp_secure, username, password, created_at, updated_at)
     VALUES (@id, @userId, 'zoho', @email, @displayName, @imapHost, @imapPort, @imapSecure,
             @smtpHost, @smtpPort, @smtpSecure, @username, @password, @now, @now)`,
  ).run({
    id: input.id,
    userId: input.userId,
    email: input.email,
    displayName: input.displayName,
    imapHost: input.imapHost,
    imapPort: input.imapPort,
    imapSecure: input.imapSecure === false ? 0 : 1,
    smtpHost: input.smtpHost,
    smtpPort: input.smtpPort,
    smtpSecure: input.smtpSecure === true ? 1 : 0,
    username: input.username,
    password: input.password,
    now: input.now,
  })
  return findAccountForUser(db, input.id, input.userId) as MailAccount
}

export function findAccountForUser(
  db: Db,
  accountId: string,
  userId: string,
): MailAccount | undefined {
  const row = db
    .prepare('SELECT * FROM accounts WHERE id = ? AND user_id = ?')
    .get(accountId, userId) as AccountRow | undefined
  return row ? toAccount(row) : undefined
}

export function listAccountsForUser(db: Db, userId: string): MailAccount[] {
  const rows = db
    .prepare('SELECT * FROM accounts WHERE user_id = ? ORDER BY created_at ASC')
    .all(userId) as AccountRow[]
  return rows.map(toAccount)
}

/** Server-internal: resolve an account by id without a user filter (sync engine only). */
export function getAccount(db: Db, accountId: string): MailAccount | undefined {
  const row = db.prepare('SELECT * FROM accounts WHERE id = ?').get(accountId) as
    | AccountRow
    | undefined
  return row ? toAccount(row) : undefined
}

/** Server-internal: every connected account across users (sync scheduler only). */
export function listAllAccounts(db: Db): MailAccount[] {
  const rows = db.prepare('SELECT * FROM accounts ORDER BY created_at ASC').all() as AccountRow[]
  return rows.map(toAccount)
}

export function findAccountByEmailForUser(
  db: Db,
  userId: string,
  email: string,
): MailAccount | undefined {
  const row = db
    .prepare('SELECT * FROM accounts WHERE user_id = ? AND email = ?')
    .get(userId, email) as AccountRow | undefined
  return row ? toAccount(row) : undefined
}

export function updateAccountCredentials(
  db: Db,
  accountId: string,
  input: {
    displayName?: string
    imapHost?: string
    imapPort?: number
    imapSecure?: boolean
    smtpHost?: string
    smtpPort?: number
    smtpSecure?: boolean
    username?: string
    password?: string
    now: number
  },
): void {
  const current = getAccount(db, accountId)
  if (!current) return
  db.prepare(
    `UPDATE accounts SET
       display_name = @displayName,
       imap_host = @imapHost, imap_port = @imapPort, imap_secure = @imapSecure,
       smtp_host = @smtpHost, smtp_port = @smtpPort, smtp_secure = @smtpSecure,
       username = @username, password = @password, updated_at = @now
     WHERE id = @id`,
  ).run({
    id: accountId,
    displayName: input.displayName ?? current.displayName,
    imapHost: input.imapHost ?? current.imapHost,
    imapPort: input.imapPort ?? current.imapPort,
    imapSecure: (input.imapSecure ?? current.imapSecure) ? 1 : 0,
    smtpHost: input.smtpHost ?? current.smtpHost,
    smtpPort: input.smtpPort ?? current.smtpPort,
    smtpSecure: (input.smtpSecure ?? current.smtpSecure) ? 1 : 0,
    username: input.username ?? current.username,
    password: input.password ?? current.password,
    now: input.now,
  })
}

export function setAccountSyncState(
  db: Db,
  accountId: string,
  input: { lastSyncAt?: number | null; lastSyncError?: string | null },
): void {
  db.prepare(
    `UPDATE accounts SET
       last_sync_at = COALESCE(@lastSyncAt, last_sync_at),
       last_sync_error = @lastSyncError
     WHERE id = @id`,
  ).run({
    id: accountId,
    lastSyncAt: input.lastSyncAt ?? null,
    lastSyncError: input.lastSyncError ?? null,
  })
}

// ── Folders ──────────────────────────────────────────────────────────────────
export function upsertFolder(
  db: Db,
  input: {
    id: string
    accountId: string
    name: string
    path: string
    delimiter?: string
    role: FolderRole
    specialUse?: string | null
    uidValidity?: number | null
    uidNext?: number | null
    unreadCount?: number
    totalCount?: number
    sortOrder?: number
    now: number
  },
): Folder {
  db.prepare(
    `INSERT INTO folders
       (id, account_id, name, path, delimiter, role, special_use, uid_validity, uid_next,
        unread_count, total_count, last_synced_at, sort_order)
     VALUES (@id, @accountId, @name, @path, @delimiter, @role, @specialUse, @uidValidity, @uidNext,
             @unreadCount, @totalCount, NULL, @sortOrder)
     ON CONFLICT(account_id, path) DO UPDATE SET
       name = excluded.name,
       delimiter = excluded.delimiter,
       role = excluded.role,
       special_use = excluded.special_use,
       uid_validity = excluded.uid_validity,
       uid_next = excluded.uid_next,
       unread_count = excluded.unread_count,
       total_count = excluded.total_count,
       sort_order = excluded.sort_order`,
  ).run({
    id: input.id,
    accountId: input.accountId,
    name: input.name,
    path: input.path,
    delimiter: input.delimiter ?? '/',
    role: input.role,
    specialUse: input.specialUse ?? null,
    uidValidity: input.uidValidity ?? null,
    uidNext: input.uidNext ?? null,
    unreadCount: input.unreadCount ?? 0,
    totalCount: input.totalCount ?? 0,
    sortOrder: input.sortOrder ?? 0,
    now: input.now,
  })
  const row = db
    .prepare('SELECT * FROM folders WHERE account_id = ? AND path = ?')
    .get(input.accountId, input.path) as FolderRow
  return toFolder(row)
}

export function listFolders(db: Db, accountId: string): Folder[] {
  const rows = db
    .prepare('SELECT * FROM folders WHERE account_id = ? ORDER BY sort_order ASC, name ASC')
    .all(accountId) as FolderRow[]
  return rows.map(toFolder)
}

export function getFolderById(db: Db, folderId: string): Folder | undefined {
  const row = db.prepare('SELECT * FROM folders WHERE id = ?').get(folderId) as
    | FolderRow
    | undefined
  return row ? toFolder(row) : undefined
}

/** Resolve a folder that belongs to one of the user's accounts (authorization). */
export function getFolderForUser(db: Db, folderId: string, userId: string): Folder | undefined {
  const row = db
    .prepare(
      `SELECT f.* FROM folders f
       JOIN accounts a ON a.id = f.account_id
       WHERE f.id = ? AND a.user_id = ?`,
    )
    .get(folderId, userId) as FolderRow | undefined
  return row ? toFolder(row) : undefined
}

export function updateFolderCounts(
  db: Db,
  folderId: string,
  input: { unreadCount: number; totalCount: number },
): void {
  db.prepare('UPDATE folders SET unread_count = ?, total_count = ? WHERE id = ?').run(
    input.unreadCount,
    input.totalCount,
    folderId,
  )
}

export function updateFolderSyncState(
  db: Db,
  folderId: string,
  input: {
    uidValidity: number | null
    uidNext: number | null
    unreadCount: number
    totalCount: number
    lastSyncedAt: number
  },
): void {
  db.prepare(
    `UPDATE folders SET
       uid_validity = ?, uid_next = ?, unread_count = ?, total_count = ?, last_synced_at = ?
     WHERE id = ?`,
  ).run(
    input.uidValidity,
    input.uidNext,
    input.unreadCount,
    input.totalCount,
    input.lastSyncedAt,
    folderId,
  )
}

/** Drop a folder's cached messages (UIDVALIDITY reset) including FTS rows. */
export function clearFolderMessages(db: Db, folderId: string): void {
  const tx = db.transaction(() => {
    db.prepare(
      `DELETE FROM mail_fts WHERE message_id IN (SELECT id FROM messages WHERE folder_id = ?)`,
    ).run(folderId)
    db.prepare(
      `DELETE FROM attachment_fts WHERE message_id IN (SELECT id FROM messages WHERE folder_id = ?)`,
    ).run(folderId)
    db.prepare(
      `DELETE FROM attachment_texts WHERE message_id IN (SELECT id FROM messages WHERE folder_id = ?)`,
    ).run(folderId)
    db.prepare('DELETE FROM messages WHERE folder_id = ?').run(folderId)
  })
  tx()
}

export function countMessages(db: Db, folderId: string): number {
  const row = db
    .prepare('SELECT COUNT(*) AS n FROM messages WHERE folder_id = ?')
    .get(folderId) as { n: number }
  return row.n
}

// ── Messages + FTS ───────────────────────────────────────────────────────────
export type NewMessage = {
  id: string
  accountId: string
  folderId: string
  uid: number
  messageId?: string | null
  threadId?: string | null
  references?: string[]
  inReplyTo?: string | null
  subject: string
  from: MailAddress[]
  to: MailAddress[]
  cc?: MailAddress[]
  dateMs: number
  internalDateMs?: number | null
  sizeBytes?: number
  flags?: string[]
  seen?: boolean
  starred?: boolean
  flagged?: boolean
  answered?: boolean
  hasAttachments?: boolean
  snippet?: string
  bodyText?: string | null
  bodyHtml?: string | null
  now: number
}

/** Insert a message envelope unless (folder_id, uid) already exists; indexes FTS. */
export function insertMessage(db: Db, input: NewMessage): { message: Message; inserted: boolean } {
  const tx = db.transaction(() => {
    const result = db
      .prepare(
        `INSERT OR IGNORE INTO messages
           (id, account_id, folder_id, uid, message_id, thread_id, references_json, in_reply_to,
            subject, from_json, to_json, cc_json, date_ms, internal_date_ms, size_bytes,
            flags_json, seen, starred, flagged, answered, has_attachments, snippet,
            body_text, body_html, created_at, updated_at)
         VALUES (@id, @accountId, @folderId, @uid, @messageId, @threadId, @referencesJson,
                 @inReplyTo, @subject, @fromJson, @toJson, @ccJson, @dateMs, @internalDateMs,
                 @sizeBytes, @flagsJson, @seen, @starred, @flagged, @answered, @hasAttachments,
                 @snippet, @bodyText, @bodyHtml, @now, @now)`,
      )
      .run({
        id: input.id,
        accountId: input.accountId,
        folderId: input.folderId,
        uid: input.uid,
        messageId: input.messageId ?? null,
        threadId: input.threadId ?? null,
        referencesJson: JSON.stringify(input.references ?? []),
        inReplyTo: input.inReplyTo ?? null,
        subject: input.subject,
        fromJson: JSON.stringify(input.from),
        toJson: JSON.stringify(input.to),
        ccJson: JSON.stringify(input.cc ?? []),
        dateMs: input.dateMs,
        internalDateMs: input.internalDateMs ?? null,
        sizeBytes: input.sizeBytes ?? 0,
        flagsJson: JSON.stringify(input.flags ?? []),
        seen: input.seen ? 1 : 0,
        starred: input.starred ? 1 : 0,
        flagged: input.flagged ? 1 : 0,
        answered: input.answered ? 1 : 0,
        hasAttachments: input.hasAttachments ? 1 : 0,
        snippet: input.snippet ?? '',
        bodyText: input.bodyText ?? null,
        bodyHtml: input.bodyHtml ?? null,
        now: input.now,
      })
    const row = db
      .prepare('SELECT * FROM messages WHERE folder_id = ? AND uid = ?')
      .get(input.folderId, input.uid) as MessageRow
    const message = toMessage(row)
    if (result.changes > 0) indexMessage(db, message)
    return { message, inserted: result.changes > 0 }
  })
  return tx()
}

function indexMessage(db: Db, message: Message): void {
  db.prepare('DELETE FROM mail_fts WHERE message_id = ?').run(message.id)
  db.prepare(
    `INSERT INTO mail_fts (message_id, user_id, subject, from_text, to_text, snippet, body_text)
     SELECT @messageId, a.user_id, @subject, @fromText, @toText, @snippet, @bodyText
     FROM accounts a WHERE a.id = @accountId`,
  ).run({
    messageId: message.id,
    accountId: message.accountId,
    subject: message.subject,
    fromText: message.from.map((a) => `${a.name} ${a.email}`).join(' '),
    toText: message.to.map((a) => `${a.name} ${a.email}`).join(' '),
    snippet: message.snippet,
    bodyText: message.bodyText ?? '',
  })
}

function toFtsQuery(query: string): string {
  return query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((term) => `"${term.replace(/"/g, '""')}"`)
    .join(' ')
}

/** Local FTS5 search scoped to one user's accounts. Newest first. */
export function searchMessages(
  db: Db,
  userId: string,
  query: string,
  limit = 50,
): Array<{ messageId: string; subject: string; snippet: string }> {
  const match = toFtsQuery(query)
  if (!match) return []
  const rows = db
    .prepare(
      `SELECT m.id AS messageId, m.subject AS subject, m.snippet AS snippet
       FROM messages m
       WHERE (
         m.id IN (SELECT message_id FROM mail_fts WHERE mail_fts MATCH ? AND user_id = ?)
         OR m.id IN (SELECT message_id FROM attachment_fts WHERE attachment_fts MATCH ? AND user_id = ?)
       )
       ORDER BY m.date_ms DESC
       LIMIT ?`,
    )
    .all(match, userId, match, userId, limit) as Array<{
    messageId: string
    subject: string
    snippet: string
  }>
  return rows
}

export type Upload = {
  id: string
  userId: string
  filename: string
  contentType: string
  sizeBytes: number
  storedPath: string
  createdAt: number
}

type UploadRow = {
  id: string
  user_id: string
  filename: string
  content_type: string
  size_bytes: number
  stored_path: string
  created_at: number
}

function toUpload(row: UploadRow): Upload {
  return {
    id: row.id,
    userId: row.user_id,
    filename: row.filename,
    contentType: row.content_type,
    sizeBytes: row.size_bytes,
    storedPath: row.stored_path,
    createdAt: row.created_at,
  }
}

export function createUpload(db: Db, upload: Upload): Upload {
  db.prepare(
    `INSERT INTO uploads (id, user_id, filename, content_type, size_bytes, stored_path, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    upload.id,
    upload.userId,
    upload.filename,
    upload.contentType,
    upload.sizeBytes,
    upload.storedPath,
    upload.createdAt,
  )
  return upload
}

export function getUploadForUser(db: Db, id: string, userId: string): Upload | undefined {
  const row = db
    .prepare('SELECT * FROM uploads WHERE id = ? AND user_id = ?')
    .get(id, userId) as UploadRow | undefined
  return row ? toUpload(row) : undefined
}

export function deleteUpload(db: Db, id: string, userId: string): boolean {
  const result = db.prepare('DELETE FROM uploads WHERE id = ? AND user_id = ?').run(id, userId)
  return result.changes > 0
}

export function listExpiredUploads(db: Db, olderThanMs: number, limit = 100): Upload[] {
  const rows = db
    .prepare('SELECT * FROM uploads WHERE created_at < ? ORDER BY created_at ASC LIMIT ?')
    .all(olderThanMs, limit) as UploadRow[]
  return rows.map(toUpload)
}

export type MessageCursor = { dateMs: number; uid: number }

export function parseMessageCursor(raw: string | undefined | null): MessageCursor | undefined {
  if (!raw) return undefined
  const match = /^(\d{1,16}):(\d{1,12})$/.exec(raw.trim())
  if (!match) return undefined
  const dateMs = Number.parseInt(match[1]!, 10)
  const uid = Number.parseInt(match[2]!, 10)
  if (!Number.isSafeInteger(dateMs) || !Number.isSafeInteger(uid)) return undefined
  return { dateMs, uid }
}

export function messageCursorOf(message: { dateMs: number; uid: number }): string {
  return `${message.dateMs}:${message.uid}`
}

export type MessageSearchFilters = {
  text?: string
  from?: string
  subject?: string
  /** Folder name, path or role (inbox, sent, archive, ...). */
  folder?: string
  unread?: boolean
  hasAttachment?: boolean
  limit?: number
  beforeCursor?: MessageCursor
}

function searchQueryParts(userId: string, filters: MessageSearchFilters) {
  const joins = [
    'JOIN accounts a ON a.id = m.account_id',
    'JOIN folders fo ON fo.id = m.folder_id',
  ]
  const where = ['a.user_id = ?']
  const params: unknown[] = [userId]
  const text = filters.text?.trim()
  if (text) {
    const match = toFtsQuery(text)
    if (!match) return null
    where.push(
      `(m.id IN (SELECT message_id FROM mail_fts WHERE mail_fts MATCH ? AND user_id = ?)
        OR m.id IN (SELECT message_id FROM attachment_fts WHERE attachment_fts MATCH ? AND user_id = ?))`,
    )
    params.push(match, userId, match, userId)
  }
  const from = filters.from?.trim().toLowerCase()
  if (from) {
    where.push('lower(m.from_json) LIKE ?')
    params.push(`%${from}%`)
  }
  const subject = filters.subject?.trim().toLowerCase()
  if (subject) {
    where.push('lower(m.subject) LIKE ?')
    params.push(`%${subject}%`)
  }
  const folder = filters.folder?.trim().toLowerCase()
  if (folder) {
    const resolvedRole = folder === 'drafts' ? 'drafts' : folder === 'trash' ? 'trash' : folder
    where.push('(lower(fo.name) = ? OR lower(fo.path) = ? OR lower(fo.role) = ?)')
    params.push(folder, folder, resolvedRole)
  } else {
    where.push("fo.role NOT IN ('trash', 'spam')")
  }
  if (filters.unread === true) where.push('m.seen = 0')
  if (filters.hasAttachment === true) where.push('m.has_attachments = 1')
  if (
    where.length === 1 &&
    !text &&
    !from &&
    !subject &&
    !folder &&
    filters.unread !== true &&
    filters.hasAttachment !== true
  ) {
    return null
  }
  return { joins, where, params }
}

/**
 * FTS5 + operator search across a user's mailboxes (newest first).
 * Text hits use mail_fts; from/subject/folder/unread/attachment filter the joins.
 * Trash and Spam are excluded unless `folder` names one explicitly.
 */
export function searchMessagesForUser(
  db: Db,
  userId: string,
  filters: MessageSearchFilters,
): Message[] {
  const limit = Math.min(Math.max(filters.limit ?? 50, 1), 100)
  const parts = searchQueryParts(userId, filters)
  if (!parts) return []
  const { joins, where, params } = parts
  if (filters.beforeCursor) {
    where.push('(m.date_ms < ? OR (m.date_ms = ? AND m.uid < ?))')
    params.push(filters.beforeCursor.dateMs, filters.beforeCursor.dateMs, filters.beforeCursor.uid)
  }
  const rows = db
    .prepare(
      `SELECT m.* FROM messages m ${joins.join(' ')}
       WHERE ${where.join(' AND ')}
       ORDER BY m.date_ms DESC, m.uid DESC
       LIMIT ?`,
    )
    .all(...params, limit) as MessageRow[]
  return rows.map(toMessage)
}

/** Total matches for the same filters, ignoring limit/cursor. */
export function countSearchMessagesForUser(
  db: Db,
  userId: string,
  filters: MessageSearchFilters,
): number {
  const parts = searchQueryParts(userId, filters)
  if (!parts) return 0
  const row = db
    .prepare(
      `SELECT COUNT(*) AS total FROM messages m ${parts.joins.join(' ')}
       WHERE ${parts.where.join(' AND ')}`,
    )
    .get(...parts.params) as { total: number } | undefined
  return row?.total ?? 0
}

export function listMessages(
  db: Db,
  opts: { folderId: string; limit?: number; beforeDateMs?: number; beforeCursor?: MessageCursor },
): Message[] {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200)
  if (opts.beforeCursor) {
    const rows = db
      .prepare(
        `SELECT * FROM messages
         WHERE folder_id = ? AND (date_ms < ? OR (date_ms = ? AND uid < ?))
         ORDER BY date_ms DESC, uid DESC LIMIT ?`,
      )
      .all(opts.folderId, opts.beforeCursor.dateMs, opts.beforeCursor.dateMs, opts.beforeCursor.uid, limit) as MessageRow[]
    return rows.map(toMessage)
  }
  const rows = opts.beforeDateMs
    ? (db
        .prepare(
          `SELECT * FROM messages WHERE folder_id = ? AND date_ms < ?
           ORDER BY date_ms DESC, uid DESC LIMIT ?`,
        )
        .all(opts.folderId, opts.beforeDateMs, limit) as MessageRow[])
    : (db
        .prepare(
          `SELECT * FROM messages WHERE folder_id = ?
           ORDER BY date_ms DESC, uid DESC LIMIT ?`,
        )
        .all(opts.folderId, limit) as MessageRow[])
  return rows.map(toMessage)
}

/** All messages for an account (thread resolution / internal views). */
export function listMessagesForAccount(db: Db, accountId: string): Message[] {
  const rows = db
    .prepare('SELECT * FROM messages WHERE account_id = ? ORDER BY date_ms ASC, uid ASC')
    .all(accountId) as MessageRow[]
  return rows.map(toMessage)
}

/**
 * Messages whose body has not been fetched yet, inbox-first then newest, so
 * the background prefetcher warms the cache for what the user is likely to open.
 */
export function listMessagesNeedingBody(db: Db, accountId: string, limit: number): Message[] {
  const bounded = Math.min(Math.max(limit, 1), 500)
  const rows = db
    .prepare(
      `SELECT m.* FROM messages m
       JOIN folders f ON f.id = m.folder_id
       WHERE m.account_id = ?
         AND m.fetched_body_at IS NULL
         AND f.role NOT IN ('trash', 'spam', 'templates')
       ORDER BY
         CASE f.role
           WHEN 'inbox' THEN 0
           WHEN 'notification' THEN 1
           WHEN 'other' THEN 2
           WHEN 'sent' THEN 3
           ELSE 4
         END,
         m.date_ms DESC,
         m.uid DESC
       LIMIT ?`,
    )
    .all(accountId, bounded) as MessageRow[]
  return rows.map(toMessage)
}

/** Remove local copies of a draft by RFC Message-ID (after IMAP replace/delete). */
export function deleteDraftsByMessageId(db: Db, accountId: string, messageId: string): number {
  const rows = db
    .prepare(
      `SELECT m.id FROM messages m
       JOIN folders f ON f.id = m.folder_id
       WHERE m.account_id = ? AND f.role = 'drafts' AND m.message_id = ?`,
    )
    .all(accountId, messageId) as Array<{ id: string }>
  for (const row of rows) {
    db.prepare('DELETE FROM mail_fts WHERE message_id = ?').run(row.id)
    db.prepare('DELETE FROM attachment_fts WHERE message_id = ?').run(row.id)
    db.prepare('DELETE FROM attachment_texts WHERE message_id = ?').run(row.id)
    db.prepare('DELETE FROM messages WHERE id = ?').run(row.id)
  }
  return rows.length
}

export function getMessageForUser(db: Db, messageId: string, userId: string): Message | undefined {
  const row = db
    .prepare(
      `SELECT m.* FROM messages m
       JOIN accounts a ON a.id = m.account_id
       WHERE m.id = ? AND a.user_id = ?`,
    )
    .get(messageId, userId) as MessageRow | undefined
  return row ? toMessage(row) : undefined
}

export function getMessageById(db: Db, messageId: string): Message | undefined {
  const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId) as
    | MessageRow
    | undefined
  return row ? toMessage(row) : undefined
}

function reindexMessage(db: Db, messageId: string): void {
  const row = db.prepare('SELECT * FROM messages WHERE id = ?').get(messageId) as
    | MessageRow
    | undefined
  if (!row) return
  const message = toMessage(row)
  db.prepare('DELETE FROM mail_fts WHERE message_id = ?').run(message.id)
  db.prepare(
    `INSERT INTO mail_fts (message_id, user_id, subject, from_text, to_text, snippet, body_text)
     SELECT @messageId, a.user_id, @subject, @fromText, @toText, @snippet, @bodyText
     FROM accounts a WHERE a.id = @accountId`,
  ).run({
    messageId: message.id,
    accountId: message.accountId,
    subject: message.subject,
    fromText: message.from.map((a) => `${a.name} ${a.email}`).join(' '),
    toText: message.to.map((a) => `${a.name} ${a.email}`).join(' '),
    snippet: message.snippet,
    bodyText: message.bodyText ?? '',
  })
}

/** Cache a fetched body on the message row and refresh its FTS entry. */
export function updateMessageBody(
  db: Db,
  messageId: string,
  input: {
    bodyText: string | null
    bodyHtml: string | null
    snippet: string
    hasAttachments: boolean
    fetchedAt: number
  },
): Message | undefined {
  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE messages SET
         body_text = @bodyText,
         body_html = @bodyHtml,
         snippet = @snippet,
         has_attachments = @hasAttachments,
         fetched_body_at = @fetchedAt,
         updated_at = @fetchedAt
       WHERE id = @id`,
    ).run({
      id: messageId,
      bodyText: input.bodyText,
      bodyHtml: input.bodyHtml,
      snippet: input.snippet,
      hasAttachments: input.hasAttachments ? 1 : 0,
      fetchedAt: input.fetchedAt,
    })
    reindexMessage(db, messageId)
  })
  tx()
  return getMessageById(db, messageId)
}

/** Update the read flag locally and mirror it in flags_json. */
export function updateMessageSeen(db: Db, messageId: string, seen: boolean, nowMs: number): void {
  const message = getMessageById(db, messageId)
  if (!message) return
  const nextFlags = message.flags.filter((f) => f.toLowerCase() !== '\\seen')
  if (seen) nextFlags.push('\\Seen')
  db.prepare('UPDATE messages SET seen = ?, flags_json = ?, updated_at = ? WHERE id = ?').run(
    seen ? 1 : 0,
    JSON.stringify(nextFlags),
    nowMs,
    messageId,
  )
}

/** Update read/star/flag locally and mirror the IMAP flags in flags_json. */
export function updateMessageFlags(
  db: Db,
  messageId: string,
  flags: { seen?: boolean; starred?: boolean; flagged?: boolean },
  nowMs: number,
): void {
  const message = getMessageById(db, messageId)
  if (!message) return
  const seen = flags.seen ?? message.seen
  const starred = flags.starred ?? message.starred
  const flagged = flags.flagged ?? message.flagged
  const nextFlags = message.flags.filter((f) => {
    const low = f.toLowerCase()
    return low !== '\\seen' && low !== '\\flagged'
  })
  if (seen) nextFlags.push('\\Seen')
  if (starred || flagged) nextFlags.push('\\Flagged')
  db.prepare(
    `UPDATE messages SET seen = ?, starred = ?, flagged = ?, flags_json = ?, updated_at = ? WHERE id = ?`,
  ).run(seen ? 1 : 0, starred ? 1 : 0, flagged ? 1 : 0, JSON.stringify(nextFlags), nowMs, messageId)
}

/** Remove a message row locally (after IMAP move/delete) including FTS + attachments. */
export function deleteMessageLocal(db: Db, messageId: string): void {
  db.prepare('DELETE FROM mail_fts WHERE message_id = ?').run(messageId)
  db.prepare('DELETE FROM attachment_fts WHERE message_id = ?').run(messageId)
  db.prepare('DELETE FROM attachment_texts WHERE message_id = ?').run(messageId)
  db.prepare('DELETE FROM attachments WHERE message_id = ?').run(messageId)
  db.prepare('DELETE FROM messages WHERE id = ?').run(messageId)
}

export type PushEndpoint = {
  id: string
  userId: string
  endpoint: string
  instance: string
  deviceName: string | null
  createdAt: number
  updatedAt: number
}

export type NotificationPrefs = {
  userId: string
  enabled: boolean
  quietStart: string
  quietEnd: string
  updatedAt: number
}

type PushEndpointRow = {
  id: string
  user_id: string
  endpoint: string
  instance: string
  device_name: string | null
  created_at: number
  updated_at: number
}

function mapPushEndpoint(row: PushEndpointRow): PushEndpoint {
  return {
    id: row.id,
    userId: row.user_id,
    endpoint: row.endpoint,
    instance: row.instance,
    deviceName: row.device_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function listPushEndpoints(db: Db, userId: string): PushEndpoint[] {
  const rows = db
    .prepare('SELECT * FROM push_endpoints WHERE user_id = ? ORDER BY created_at ASC')
    .all(userId) as PushEndpointRow[]
  return rows.map(mapPushEndpoint)
}

export function findPushEndpoint(db: Db, userId: string, instance: string): PushEndpoint | null {
  const row = db
    .prepare('SELECT * FROM push_endpoints WHERE user_id = ? AND instance = ?')
    .get(userId, instance) as PushEndpointRow | undefined
  return row ? mapPushEndpoint(row) : null
}

export function upsertPushEndpoint(
  db: Db,
  input: {
    id: string
    userId: string
    endpoint: string
    instance: string
    deviceName?: string | null
    now: number
  },
): PushEndpoint {
  const existing = findPushEndpoint(db, input.userId, input.instance)
  if (existing) {
    db.prepare(
      `UPDATE push_endpoints SET endpoint = ?, device_name = ?, updated_at = ? WHERE id = ?`,
    ).run(input.endpoint, input.deviceName ?? existing.deviceName, input.now, existing.id)
    return findPushEndpoint(db, input.userId, input.instance) as PushEndpoint
  }
  db.prepare(
    `INSERT INTO push_endpoints (id, user_id, endpoint, instance, device_name, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.id,
    input.userId,
    input.endpoint,
    input.instance,
    input.deviceName ?? null,
    input.now,
    input.now,
  )
  return findPushEndpoint(db, input.userId, input.instance) as PushEndpoint
}

export function deletePushEndpoint(db: Db, userId: string, instance: string): boolean {
  const result = db
    .prepare('DELETE FROM push_endpoints WHERE user_id = ? AND instance = ?')
    .run(userId, instance)
  return result.changes > 0
}

export function getNotificationPrefs(db: Db, userId: string): NotificationPrefs {
  const row = db
    .prepare('SELECT * FROM notification_prefs WHERE user_id = ?')
    .get(userId) as
    | { user_id: string; enabled: number; quiet_start: string; quiet_end: string; updated_at: number }
    | undefined
  if (!row) {
    return {
      userId,
      enabled: true,
      quietStart: '22:00',
      quietEnd: '07:00',
      updatedAt: 0,
    }
  }
  return {
    userId: row.user_id,
    enabled: row.enabled === 1,
    quietStart: row.quiet_start,
    quietEnd: row.quiet_end,
    updatedAt: row.updated_at,
  }
}

export function upsertNotificationPrefs(
  db: Db,
  input: { userId: string; enabled: boolean; quietStart: string; quietEnd: string; now: number },
): NotificationPrefs {
  db.prepare(
    `INSERT INTO notification_prefs (user_id, enabled, quiet_start, quiet_end, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       enabled = excluded.enabled,
       quiet_start = excluded.quiet_start,
       quiet_end = excluded.quiet_end,
       updated_at = excluded.updated_at`,
  ).run(input.userId, input.enabled ? 1 : 0, input.quietStart, input.quietEnd, input.now)
  return getNotificationPrefs(db, input.userId)
}

/** Claim a delivery slot so a message can never push twice to one endpoint. */
export function claimPushDelivery(
  db: Db,
  input: { id: string; userId: string; endpointId: string; messageId: string; sentAt: number },
): boolean {
  const result = db
    .prepare(
      `INSERT OR IGNORE INTO push_deliveries (id, user_id, endpoint_id, message_id, sent_at, ok)
       VALUES (?, ?, ?, ?, ?, 1)`,
    )
    .run(input.id, input.userId, input.endpointId, input.messageId, input.sentAt)
  return result.changes > 0
}

export function markPushDelivery(db: Db, id: string, ok: boolean): void {
  db.prepare('UPDATE push_deliveries SET ok = ? WHERE id = ?').run(ok ? 1 : 0, id)
}

export function listPushEndpointsForUser(db: Db, userId: string): PushEndpoint[] {
  return listPushEndpoints(db, userId)
}

export type UserSettings = {
  userId: string
  signature: string
  theme: 'system' | 'dark' | 'light'
  updatedAt: number
}

export function getUserSettings(db: Db, userId: string): UserSettings {
  const row = db
    .prepare('SELECT user_id, signature, theme, updated_at FROM user_settings WHERE user_id = ?')
    .get(userId) as
    | { user_id: string; signature: string; theme: string; updated_at: number }
    | undefined
  if (!row) {
    return { userId, signature: '', theme: 'system', updatedAt: 0 }
  }
  const theme = row.theme === 'dark' || row.theme === 'light' ? row.theme : 'system'
  return { userId, signature: row.signature, theme, updatedAt: row.updated_at }
}

export function upsertUserSettings(
  db: Db,
  userId: string,
  input: { signature?: string; theme?: 'system' | 'dark' | 'light' },
  nowMs: number,
): UserSettings {
  const current = getUserSettings(db, userId)
  const next = {
    signature: input.signature ?? current.signature,
    theme: input.theme ?? current.theme,
  }
  db.prepare(
    `INSERT INTO user_settings (user_id, signature, theme, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       signature = excluded.signature,
       theme = excluded.theme,
       updated_at = excluded.updated_at`,
  ).run(userId, next.signature, next.theme, nowMs)
  return { userId, ...next, updatedAt: nowMs }
}

export type Contact = {
  name: string
  email: string
  count: number
}

/**
 * Derive recipient contacts from the user's own message history (never an
 * external address book). Excludes Trash/Spam and the user's own addresses.
 */
export function listContactsForUser(
  db: Db,
  userId: string,
  query = '',
  limit = 8,
): Contact[] {
  const own = new Set(
    listAccountsForUser(db, userId).map((account) => account.email.trim().toLowerCase()),
  )
  const rows = db
    .prepare(
      `SELECT m.from_json, m.to_json, m.cc_json
       FROM messages m
       JOIN accounts a ON a.id = m.account_id
       JOIN folders f ON f.id = m.folder_id
       WHERE a.user_id = ? AND f.role NOT IN ('trash', 'spam')
       ORDER BY m.date_ms DESC
       LIMIT 5000`,
    )
    .all(userId) as Array<{ from_json: string; to_json: string; cc_json: string }>
  const needle = query.trim().toLowerCase()
  const contacts = new Map<string, Contact>()
  const add = (raw: string) => {
    let list: unknown
    try {
      list = JSON.parse(raw)
    } catch {
      return
    }
    if (!Array.isArray(list)) return
    for (const item of list) {
      if (!item || typeof item !== 'object') continue
      const email = String((item as { email?: unknown }).email ?? '').trim().toLowerCase()
      const name = String((item as { name?: unknown }).name ?? '').trim()
      if (!email || !email.includes('@') || own.has(email)) continue
      const existing = contacts.get(email)
      if (existing) {
        existing.count += 1
        if (!existing.name && name) existing.name = name
      } else {
        contacts.set(email, { name, email, count: 1 })
      }
    }
  }
  for (const row of rows) {
    add(row.from_json)
    add(row.to_json)
    add(row.cc_json)
  }
  return [...contacts.values()]
    .filter(
      (contact) =>
        !needle ||
        contact.email.includes(needle) ||
        contact.name.toLowerCase().includes(needle),
    )
    .sort(
      (a, b) =>
        b.count - a.count ||
        (a.name || a.email).localeCompare(b.name || b.email, undefined, { sensitivity: 'base' }),
    )
    .slice(0, Math.max(1, Math.min(limit, 25)))
}

export type ApiTokenScope = 'full' | 'read_only'

export type ApiToken = {
  id: string
  userId: string
  name: string
  prefix: string
  tokenHash: string
  scope: ApiTokenScope
  createdAt: number
  lastUsedAt: number | null
  expiresAt: number | null
  revokedAt: number | null
}

type ApiTokenRow = {
  id: string
  user_id: string
  name: string
  prefix: string
  token_hash: string
  scope: string | null
  created_at: number
  last_used_at: number | null
  expires_at: number | null
  revoked_at: number | null
}

function toApiToken(row: ApiTokenRow): ApiToken {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    prefix: row.prefix,
    tokenHash: row.token_hash,
    scope: row.scope === 'read_only' ? 'read_only' : 'full',
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
    expiresAt: row.expires_at ?? null,
    revokedAt: row.revoked_at,
  }
}

export function createApiToken(
  db: Db,
  input: {
    id: string
    userId: string
    name: string
    prefix: string
    tokenHash: string
    scope?: ApiTokenScope
    expiresAt?: number | null
    now: number
  },
): ApiToken {
  db.prepare(
    `INSERT INTO api_tokens (id, user_id, name, prefix, token_hash, scope, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.id,
    input.userId,
    input.name,
    input.prefix,
    input.tokenHash,
    input.scope ?? 'full',
    input.now,
    input.expiresAt ?? null,
  )
  return getApiToken(db, input.id) as ApiToken
}

export function getApiToken(db: Db, id: string): ApiToken | undefined {
  const row = db.prepare('SELECT * FROM api_tokens WHERE id = ?').get(id) as ApiTokenRow | undefined
  return row ? toApiToken(row) : undefined
}

export function listApiTokens(db: Db, userId: string): ApiToken[] {
  const rows = db
    .prepare('SELECT * FROM api_tokens WHERE user_id = ? ORDER BY created_at DESC')
    .all(userId) as ApiTokenRow[]
  return rows.map(toApiToken)
}

export function findApiTokenWithUserByTokenHash(
  db: Db,
  tokenHash: string,
): { token: ApiToken; user: User } | null {
  const row = db.prepare('SELECT * FROM api_tokens WHERE token_hash = ?').get(tokenHash) as
    | ApiTokenRow
    | undefined
  if (!row) return null
  const user = getUser(db, row.user_id)
  if (!user) return null
  return { token: toApiToken(row), user }
}

export function touchApiToken(db: Db, tokenId: string, nowMs: number): void {
  db.prepare('UPDATE api_tokens SET last_used_at = ? WHERE id = ?').run(nowMs, tokenId)
}

export function revokeApiToken(db: Db, id: string, userId: string, nowMs: number): boolean {
  const result = db
    .prepare('UPDATE api_tokens SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL')
    .run(nowMs, id, userId)
  return result.changes > 0
}

export type Template = {
  id: string
  name: string
  subject: string
  body: string
  createdAt: number
  updatedAt: number
}

type TemplateRow = {
  id: string
  user_id: string
  name: string
  subject: string
  body: string
  created_at: number
  updated_at: number
}

function toTemplate(row: TemplateRow): Template {
  return {
    id: row.id,
    name: row.name,
    subject: row.subject,
    body: row.body,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function listTemplates(db: Db, userId: string): Template[] {
  const rows = db
    .prepare('SELECT * FROM templates WHERE user_id = ? ORDER BY name COLLATE NOCASE ASC')
    .all(userId) as TemplateRow[]
  return rows.map(toTemplate)
}

export function getTemplate(db: Db, id: string, userId: string): Template | undefined {
  const row = db
    .prepare('SELECT * FROM templates WHERE id = ? AND user_id = ?')
    .get(id, userId) as TemplateRow | undefined
  return row ? toTemplate(row) : undefined
}

export function createTemplate(
  db: Db,
  input: {
    id: string
    userId: string
    name: string
    subject: string
    body: string
    now: number
  },
): Template {
  db.prepare(
    `INSERT INTO templates (id, user_id, name, subject, body, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(input.id, input.userId, input.name, input.subject, input.body, input.now, input.now)
  return getTemplate(db, input.id, input.userId) as Template
}

export function updateTemplate(
  db: Db,
  input: {
    id: string
    userId: string
    name?: string
    subject?: string
    body?: string
    now: number
  },
): Template | undefined {
  const current = getTemplate(db, input.id, input.userId)
  if (!current) return undefined
  db.prepare(
    `UPDATE templates SET name = ?, subject = ?, body = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`,
  ).run(
    input.name ?? current.name,
    input.subject ?? current.subject,
    input.body ?? current.body,
    input.now,
    input.id,
    input.userId,
  )
  return getTemplate(db, input.id, input.userId)
}

export function deleteTemplate(db: Db, id: string, userId: string): boolean {
  const result = db.prepare('DELETE FROM templates WHERE id = ? AND user_id = ?').run(id, userId)
  return result.changes > 0
}

export type SnoozeJob = {
  id: string
  userId: string
  accountId: string
  messageId: string
  rfcMessageId: string
  returnPath: string
  subject: string
  snoozeUntil: number
  createdAt: number
  attempts: number
  lastError: string | null
  nextAttemptAt: number | null
  failedAt: number | null
}

type SnoozeRow = {
  id: string
  user_id: string
  account_id: string
  message_id: string
  rfc_message_id: string
  return_path: string
  subject: string | null
  snooze_until: number
  created_at: number
  done_at: number | null
  attempts: number
  last_error: string | null
  next_attempt_at: number | null
  failed_at: number | null
}

function toSnooze(row: SnoozeRow): SnoozeJob {
  return {
    id: row.id,
    userId: row.user_id,
    accountId: row.account_id,
    messageId: row.message_id,
    rfcMessageId: row.rfc_message_id,
    returnPath: row.return_path,
    subject: row.subject ?? '',
    snoozeUntil: row.snooze_until,
    createdAt: row.created_at,
    attempts: row.attempts,
    lastError: row.last_error,
    nextAttemptAt: row.next_attempt_at ?? null,
    failedAt: row.failed_at ?? null,
  }
}

export function createSnooze(
  db: Db,
  input: {
    id: string
    userId: string
    accountId: string
    messageId: string
    rfcMessageId: string
    returnPath: string
    subject?: string
    snoozeUntil: number
    now: number
  },
): SnoozeJob {
  db.prepare(
    `INSERT INTO snoozes (id, user_id, account_id, message_id, rfc_message_id, return_path, subject, snooze_until, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.id,
    input.userId,
    input.accountId,
    input.messageId,
    input.rfcMessageId,
    input.returnPath,
    input.subject ?? '',
    input.snoozeUntil,
    input.now,
  )
  return getSnooze(db, input.id) as SnoozeJob
}

export function getSnooze(db: Db, id: string): SnoozeJob | undefined {
  const row = db.prepare('SELECT * FROM snoozes WHERE id = ?').get(id) as SnoozeRow | undefined
  return row ? toSnooze(row) : undefined
}

export function listDueSnoozes(db: Db, nowMs: number, limit = 25): SnoozeJob[] {
  const rows = db
    .prepare(
      `SELECT * FROM snoozes
       WHERE done_at IS NULL AND failed_at IS NULL
         AND COALESCE(next_attempt_at, snooze_until) <= ?
       ORDER BY COALESCE(next_attempt_at, snooze_until) ASC LIMIT ?`,
    )
    .all(nowMs, limit) as SnoozeRow[]
  return rows.map(toSnooze)
}

export function listActiveSnoozesForUser(db: Db, userId: string): SnoozeJob[] {
  const rows = db
    .prepare(
      `SELECT * FROM snoozes WHERE user_id = ? AND done_at IS NULL ORDER BY snooze_until ASC`,
    )
    .all(userId) as SnoozeRow[]
  return rows.map(toSnooze)
}

export function markSnoozeDone(db: Db, id: string, nowMs: number): void {
  db.prepare(
    'UPDATE snoozes SET done_at = ?, last_error = NULL, next_attempt_at = NULL WHERE id = ?',
  ).run(nowMs, id)
}

export function recordSnoozeFailure(
  db: Db,
  id: string,
  error: string,
  nextAttemptAt?: number | null,
): void {
  db.prepare(
    `UPDATE snoozes
     SET attempts = attempts + 1, last_error = ?, next_attempt_at = ?
     WHERE id = ?`,
  ).run(error.slice(0, 300), nextAttemptAt ?? null, id)
}

/** Stop retrying after the retry cap is reached (retained for UI/history). */
export function markSnoozeFailed(db: Db, id: string, error: string, nowMs: number): void {
  db.prepare(
    `UPDATE snoozes
     SET attempts = attempts + 1, last_error = ?, failed_at = ?, next_attempt_at = NULL
     WHERE id = ?`,
  ).run(error.slice(0, 300), nowMs, id)
}

/** Cancel an active snooze job after a manual Return now. */
export function markSnoozeReturned(db: Db, id: string, nowMs: number): void {
  markSnoozeDone(db, id, nowMs)
}

/** Find the most recent restored/current message id for a snooze's RFC Message-ID. */
export function findMessageIdByRfcIdForUser(
  db: Db,
  userId: string,
  accountId: string,
  rfcMessageId: string,
): string | null {
  const rows = db
    .prepare(
      `SELECT m.id, m.message_id FROM messages m
       JOIN accounts a ON a.id = m.account_id
       WHERE a.user_id = ? AND m.account_id = ?
       ORDER BY m.updated_at DESC LIMIT 200`,
    )
    .all(userId, accountId) as Array<{ id: string; message_id: string | null }>
  const norm = (value: string | null | undefined): string => {
    if (!value) return ''
    const angle = /<([^<>]+)>/.exec(value)
    return (angle?.[1] ?? value).trim().toLowerCase()
  }
  const target = norm(rfcMessageId)
  if (!target) return null
  return rows.find((row) => norm(row.message_id) === target)?.id ?? null
}

export function listAttachmentsForMessage(db: Db, messageId: string): Attachment[] {
  const rows = db
    .prepare('SELECT * FROM attachments WHERE message_id = ? ORDER BY rowid ASC')
    .all(messageId) as AttachmentRow[]
  return rows.map(toAttachment)
}

export function replaceAttachments(
  db: Db,
  messageId: string,
  input: Array<{
    id: string
    filename: string
    contentType: string
    sizeBytes: number
    contentId: string | null
    partId: string | null
    storedPath: string | null
    cachedAt?: number | null
  }>,
): void {
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM attachment_fts WHERE message_id = ?').run(messageId)
    db.prepare('DELETE FROM attachment_texts WHERE message_id = ?').run(messageId)
    db.prepare('DELETE FROM attachments WHERE message_id = ?').run(messageId)
    const insert = db.prepare(
      `INSERT INTO attachments
         (id, message_id, filename, content_type, size_bytes, content_id, part_id, stored_path, cached_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    for (const att of input) {
      insert.run(
        att.id,
        messageId,
        att.filename,
        att.contentType,
        att.sizeBytes,
        att.contentId,
        att.partId,
        att.storedPath,
        att.cachedAt ?? null,
      )
    }
  })
  tx()
}

/** Mark an attachment's cached binary path + last-used timestamp. */
export function setAttachmentCache(
  db: Db,
  attachmentId: string,
  storedPath: string | null,
  cachedAt: number | null,
): void {
  db.prepare('UPDATE attachments SET stored_path = ?, cached_at = ? WHERE id = ?').run(
    storedPath,
    cachedAt,
    attachmentId,
  )
}

/** Drop an attachment binary from cache while keeping metadata + text index. */
export function clearAttachmentCache(db: Db, attachmentId: string): void {
  db.prepare('UPDATE attachments SET stored_path = NULL, cached_at = NULL WHERE id = ?').run(
    attachmentId,
  )
}

export type CachedAttachmentRow = Attachment & { accountId: string; userId: string }

/** Cached binary attachments (oldest/least-recently-cached first) for pruning. */
export function listCachedAttachments(db: Db): CachedAttachmentRow[] {
  const rows = db
    .prepare(
      `SELECT att.*, m.account_id AS account_id, a.user_id AS user_id
       FROM attachments att
       JOIN messages m ON m.id = att.message_id
       JOIN accounts a ON a.id = m.account_id
       WHERE att.stored_path IS NOT NULL
       ORDER BY COALESCE(att.cached_at, 0) ASC, att.rowid ASC`,
    )
    .all() as Array<AttachmentRow & { account_id: string; user_id: string }>
  return rows.map((row) => ({
    ...toAttachment(row),
    accountId: row.account_id,
    userId: row.user_id,
  }))
}

/**
 * Store extracted attachment text + FTS row (M9). Called when a body is fetched
 * or an attachment is re-downloaded; pruned binaries do not remove this row.
 */
export function indexAttachmentText(
  db: Db,
  input: {
    attachmentId: string
    messageId: string
    userId: string
    filename: string
    text: string
    nowMs: number
  },
): void {
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM attachment_fts WHERE attachment_id = ?').run(input.attachmentId)
    db.prepare(
      `INSERT INTO attachment_texts (attachment_id, message_id, user_id, filename, content_text, indexed_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(attachment_id) DO UPDATE SET
         message_id = excluded.message_id,
         user_id = excluded.user_id,
         filename = excluded.filename,
         content_text = excluded.content_text,
         indexed_at = excluded.indexed_at`,
    ).run(
      input.attachmentId,
      input.messageId,
      input.userId,
      input.filename,
      input.text,
      input.nowMs,
    )
    db.prepare(
      `INSERT INTO attachment_fts (attachment_id, message_id, user_id, filename, content_text)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(input.attachmentId, input.messageId, input.userId, input.filename, input.text)
  })
  tx()
}

/** Attachment text rows for one message (tests / search hints). */
export function listAttachmentTextsForMessage(
  db: Db,
  messageId: string,
): Array<{ attachmentId: string; filename: string; contentText: string }> {
  const rows = db
    .prepare('SELECT attachment_id, filename, content_text FROM attachment_texts WHERE message_id = ?')
    .all(messageId) as Array<{ attachment_id: string; filename: string; content_text: string }>
  return rows.map((row) => ({
    attachmentId: row.attachment_id,
    filename: row.filename,
    contentText: row.content_text,
  }))
}

/** Resolve an attachment only if its message belongs to one of the user's accounts. */
export function getAttachmentForUser(
  db: Db,
  attachmentId: string,
  userId: string,
): { attachment: Attachment; messageId: string } | undefined {
  const row = db
    .prepare(
      `SELECT att.* FROM attachments att
       JOIN messages m ON m.id = att.message_id
       JOIN accounts a ON a.id = m.account_id
       WHERE att.id = ? AND a.user_id = ?`,
    )
    .get(attachmentId, userId) as AttachmentRow | undefined
  if (!row) return undefined
  return { attachment: toAttachment(row), messageId: row.message_id }
}
