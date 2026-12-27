import type { Db } from './db.ts'

// ── M10 filters / rules ─────────────────────────────────────────────────────

export type MailFilter = {
  id: string
  userId: string
  accountId: string | null
  name: string
  fromContains: string
  subjectContains: string
  actionMoveToPath: string | null
  actionMarkRead: boolean
  actionStar: boolean
  actionTrash: boolean
  enabled: boolean
  sortOrder: number
  createdAt: number
  updatedAt: number
}

type MailFilterRow = {
  id: string
  user_id: string
  account_id: string | null
  name: string
  from_contains: string
  subject_contains: string
  action_move_to_path: string | null
  action_mark_read: number
  action_star: number
  action_trash: number
  enabled: number
  sort_order: number
  created_at: number
  updated_at: number
}

function toFilter(row: MailFilterRow): MailFilter {
  return {
    id: row.id,
    userId: row.user_id,
    accountId: row.account_id,
    name: row.name,
    fromContains: row.from_contains,
    subjectContains: row.subject_contains,
    actionMoveToPath: row.action_move_to_path,
    actionMarkRead: row.action_mark_read === 1,
    actionStar: row.action_star === 1,
    actionTrash: row.action_trash === 1,
    enabled: row.enabled === 1,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function listFiltersForUser(db: Db, userId: string): MailFilter[] {
  const rows = db
    .prepare('SELECT * FROM mail_filters WHERE user_id = ? ORDER BY sort_order ASC, created_at ASC')
    .all(userId) as MailFilterRow[]
  return rows.map(toFilter)
}

export function getFilterForUser(db: Db, id: string, userId: string): MailFilter | undefined {
  const row = db
    .prepare('SELECT * FROM mail_filters WHERE id = ? AND user_id = ?')
    .get(id, userId) as MailFilterRow | undefined
  return row ? toFilter(row) : undefined
}

export function listEnabledFiltersForAccount(
  db: Db,
  userId: string,
  accountId: string,
): MailFilter[] {
  const rows = db
    .prepare(
      `SELECT * FROM mail_filters
       WHERE user_id = ? AND enabled = 1 AND (account_id IS NULL OR account_id = ?)
       ORDER BY sort_order ASC, created_at ASC`,
    )
    .all(userId, accountId) as MailFilterRow[]
  return rows.map(toFilter)
}

export function createFilter(
  db: Db,
  input: {
    id: string
    userId: string
    accountId: string | null
    name: string
    fromContains: string
    subjectContains: string
    actionMoveToPath: string | null
    actionMarkRead: boolean
    actionStar: boolean
    actionTrash: boolean
    enabled: boolean
    sortOrder?: number
    now: number
  },
): MailFilter {
  db.prepare(
    `INSERT INTO mail_filters
       (id, user_id, account_id, name, from_contains, subject_contains, action_move_to_path,
        action_mark_read, action_star, action_trash, enabled, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.id,
    input.userId,
    input.accountId,
    input.name,
    input.fromContains,
    input.subjectContains,
    input.actionMoveToPath,
    input.actionMarkRead ? 1 : 0,
    input.actionStar ? 1 : 0,
    input.actionTrash ? 1 : 0,
    input.enabled ? 1 : 0,
    input.sortOrder ?? 0,
    input.now,
    input.now,
  )
  return getFilterForUser(db, input.id, input.userId) as MailFilter
}

export function updateFilter(
  db: Db,
  input: {
    id: string
    userId: string
    name?: string
    fromContains?: string
    subjectContains?: string
    actionMoveToPath?: string | null
    actionMarkRead?: boolean
    actionStar?: boolean
    actionTrash?: boolean
    enabled?: boolean
    sortOrder?: number
    now: number
  },
): MailFilter | undefined {
  const existing = getFilterForUser(db, input.id, input.userId)
  if (!existing) return undefined
  db.prepare(
    `UPDATE mail_filters SET
       name = ?, from_contains = ?, subject_contains = ?, action_move_to_path = ?,
       action_mark_read = ?, action_star = ?, action_trash = ?, enabled = ?,
       sort_order = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`,
  ).run(
    input.name ?? existing.name,
    input.fromContains ?? existing.fromContains,
    input.subjectContains ?? existing.subjectContains,
    input.actionMoveToPath !== undefined ? input.actionMoveToPath : existing.actionMoveToPath,
    (input.actionMarkRead ?? existing.actionMarkRead) ? 1 : 0,
    (input.actionStar ?? existing.actionStar) ? 1 : 0,
    (input.actionTrash ?? existing.actionTrash) ? 1 : 0,
    (input.enabled ?? existing.enabled) ? 1 : 0,
    input.sortOrder ?? existing.sortOrder,
    input.now,
    input.id,
    input.userId,
  )
  return getFilterForUser(db, input.id, input.userId)
}

export function deleteFilter(db: Db, id: string, userId: string): boolean {
  return db.prepare('DELETE FROM mail_filters WHERE id = ? AND user_id = ?').run(id, userId).changes > 0
}

// ── M10 scheduled / undo sends ──────────────────────────────────────────────

export type ScheduledSendStatus = 'pending' | 'sending' | 'sent' | 'failed' | 'cancelled'

export type ScheduledSend = {
  id: string
  userId: string
  accountId: string
  rawPath: string
  recipients: string[]
  subject: string
  scheduledFor: number
  status: ScheduledSendStatus
  attempts: number
  lastError: string | null
  createdAt: number
  updatedAt: number
  sentAt: number | null
}

type ScheduledSendRow = {
  id: string
  user_id: string
  account_id: string
  raw_path: string
  recipients_json: string
  subject: string
  scheduled_for: number
  status: string
  attempts: number
  last_error: string | null
  created_at: number
  updated_at: number
  sent_at: number | null
}

function toScheduledSend(row: ScheduledSendRow): ScheduledSend {
  let recipients: string[] = []
  try {
    const parsed = JSON.parse(row.recipients_json)
    if (Array.isArray(parsed)) recipients = parsed.filter((item): item is string => typeof item === 'string')
  } catch {
    recipients = []
  }
  return {
    id: row.id,
    userId: row.user_id,
    accountId: row.account_id,
    rawPath: row.raw_path,
    recipients,
    subject: row.subject,
    scheduledFor: row.scheduled_for,
    status: row.status as ScheduledSendStatus,
    attempts: row.attempts,
    lastError: row.last_error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    sentAt: row.sent_at,
  }
}

export function createScheduledSend(
  db: Db,
  input: {
    id: string
    userId: string
    accountId: string
    rawPath: string
    recipients: string[]
    subject: string
    scheduledFor: number
    now: number
  },
): ScheduledSend {
  db.prepare(
    `INSERT INTO scheduled_sends
       (id, user_id, account_id, raw_path, recipients_json, subject, scheduled_for, status,
        attempts, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?, ?)`,
  ).run(
    input.id,
    input.userId,
    input.accountId,
    input.rawPath,
    JSON.stringify(input.recipients),
    input.subject,
    input.scheduledFor,
    input.now,
    input.now,
  )
  return getScheduledSendForUser(db, input.id, input.userId) as ScheduledSend
}

export function getScheduledSend(db: Db, id: string): ScheduledSend | undefined {
  const row = db.prepare('SELECT * FROM scheduled_sends WHERE id = ?').get(id) as
    | ScheduledSendRow
    | undefined
  return row ? toScheduledSend(row) : undefined
}

export function getScheduledSendForUser(
  db: Db,
  id: string,
  userId: string,
): ScheduledSend | undefined {
  const row = db
    .prepare('SELECT * FROM scheduled_sends WHERE id = ? AND user_id = ?')
    .get(id, userId) as ScheduledSendRow | undefined
  return row ? toScheduledSend(row) : undefined
}

export function listScheduledSendsForUser(
  db: Db,
  userId: string,
  limit = 50,
): ScheduledSend[] {
  const rows = db
    .prepare(
      `SELECT * FROM scheduled_sends
       WHERE user_id = ? AND status IN ('pending', 'sending', 'failed')
       ORDER BY scheduled_for ASC LIMIT ?`,
    )
    .all(userId, limit) as ScheduledSendRow[]
  return rows.map(toScheduledSend)
}

export function listDueScheduledSends(db: Db, nowMs: number, limit = 10): ScheduledSend[] {
  const rows = db
    .prepare(
      `SELECT * FROM scheduled_sends
       WHERE status = 'pending' AND scheduled_for <= ?
       ORDER BY scheduled_for ASC LIMIT ?`,
    )
    .all(nowMs, limit) as ScheduledSendRow[]
  return rows.map(toScheduledSend)
}

export function claimScheduledSend(db: Db, id: string, nowMs: number): boolean {
  return (
    db
      .prepare(
        `UPDATE scheduled_sends SET status = 'sending', updated_at = ?
         WHERE id = ? AND status = 'pending'`,
      )
      .run(nowMs, id).changes > 0
  )
}

export function markScheduledSendSent(
  db: Db,
  id: string,
  nowMs: number,
  attempts?: number,
): void {
  db.prepare(
    `UPDATE scheduled_sends SET status = 'sent', sent_at = ?, updated_at = ?,
       last_error = NULL, attempts = COALESCE(?, attempts)
     WHERE id = ?`,
  ).run(nowMs, nowMs, attempts ?? null, id)
}

export function rescheduleScheduledSend(
  db: Db,
  id: string,
  nextForMs: number,
  error: string,
  attempts: number,
  nowMs: number,
): void {
  db.prepare(
    `UPDATE scheduled_sends SET status = 'pending', scheduled_for = ?, last_error = ?,
       attempts = ?, updated_at = ?
     WHERE id = ?`,
  ).run(nextForMs, error.slice(0, 500), attempts, nowMs, id)
}

export function markScheduledSendFailed(
  db: Db,
  id: string,
  error: string,
  attempts: number,
  nowMs: number,
): void {
  db.prepare(
    `UPDATE scheduled_sends SET status = 'failed', last_error = ?, attempts = ?, updated_at = ?
     WHERE id = ?`,
  ).run(error.slice(0, 500), attempts, nowMs, id)
}

export function cancelScheduledSendForUser(db: Db, id: string, userId: string, nowMs: number): boolean {
  return (
    db
      .prepare(
        `UPDATE scheduled_sends SET status = 'cancelled', updated_at = ?
         WHERE id = ? AND user_id = ? AND status = 'pending'`,
      )
      .run(nowMs, id, userId).changes > 0
  )
}

export function retryFailedScheduledSend(
  db: Db,
  id: string,
  userId: string,
  scheduledFor: number,
  nowMs: number,
): boolean {
  return (
    db
      .prepare(
        `UPDATE scheduled_sends SET status = 'pending', scheduled_for = ?, attempts = 0,
           last_error = NULL, updated_at = ?
         WHERE id = ? AND user_id = ? AND status = 'failed'`,
      )
      .run(scheduledFor, nowMs, id, userId).changes > 0
  )
}

// ── M10 TOTP / recovery codes / passkeys ────────────────────────────────────

export type UserTotp = {
  userId: string
  secret: string
  enabledAt: number | null
  lastUsedStep: number | null
  createdAt: number
  updatedAt: number
}

export function getTotp(db: Db, userId: string): UserTotp | undefined {
  const row = db.prepare('SELECT * FROM user_totp WHERE user_id = ?').get(userId) as
    | {
        user_id: string
        secret: string
        enabled_at: number | null
        last_used_step: number | null
        created_at: number
        updated_at: number
      }
    | undefined
  if (!row) return undefined
  return {
    userId: row.user_id,
    secret: row.secret,
    enabledAt: row.enabled_at,
    lastUsedStep: row.last_used_step,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function upsertTotpSecret(
  db: Db,
  input: { userId: string; secret: string; now: number },
): void {
  db.prepare(
    `INSERT INTO user_totp (user_id, secret, enabled_at, last_used_step, created_at, updated_at)
     VALUES (?, ?, NULL, NULL, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET secret = excluded.secret, enabled_at = NULL,
       last_used_step = NULL, updated_at = excluded.updated_at`,
  ).run(input.userId, input.secret, input.now, input.now)
}

export function enableTotp(db: Db, userId: string, nowMs: number): void {
  db.prepare('UPDATE user_totp SET enabled_at = ?, updated_at = ? WHERE user_id = ?').run(
    nowMs,
    nowMs,
    userId,
  )
}

export function touchTotpStep(db: Db, userId: string, step: number, nowMs: number): void {
  db.prepare(
    'UPDATE user_totp SET last_used_step = ?, updated_at = ? WHERE user_id = ?',
  ).run(step, nowMs, userId)
}

export function disableTotp(db: Db, userId: string): void {
  db.transaction(() => {
    db.prepare('DELETE FROM user_totp WHERE user_id = ?').run(userId)
    db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(userId)
  })()
}

export function replaceRecoveryCodes(
  db: Db,
  userId: string,
  codes: Array<{ id: string; codeHash: string }>,
  nowMs: number,
): void {
  db.transaction(() => {
    db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(userId)
    const insert = db.prepare(
      `INSERT INTO recovery_codes (id, user_id, code_hash, used_at, created_at)
       VALUES (?, ?, ?, NULL, ?)`,
    )
    for (const code of codes) insert.run(code.id, userId, code.codeHash, nowMs)
  })()
}

export function consumeRecoveryCode(db: Db, userId: string, codeHash: string, nowMs: number): boolean {
  const result = db
    .prepare(
      `UPDATE recovery_codes SET used_at = ?
       WHERE id = (
         SELECT id FROM recovery_codes WHERE user_id = ? AND code_hash = ? AND used_at IS NULL LIMIT 1
       )`,
    )
    .run(nowMs, userId, codeHash)
  return result.changes > 0
}

export function countUnusedRecoveryCodes(db: Db, userId: string): number {
  const row = db
    .prepare('SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ? AND used_at IS NULL')
    .get(userId) as { n: number }
  return row.n
}

export type WebAuthnCredential = {
  id: string
  userId: string
  credentialId: string
  publicKey: string
  counter: number
  transports: string
  name: string
  createdAt: number
  lastUsedAt: number | null
}

type WebAuthnCredentialRow = {
  id: string
  user_id: string
  credential_id: string
  public_key: string
  counter: number
  transports: string
  name: string
  created_at: number
  last_used_at: number | null
}

function toCredential(row: WebAuthnCredentialRow): WebAuthnCredential {
  return {
    id: row.id,
    userId: row.user_id,
    credentialId: row.credential_id,
    publicKey: row.public_key,
    counter: row.counter,
    transports: row.transports,
    name: row.name,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
  }
}

export function listWebAuthnCredentials(db: Db, userId: string): WebAuthnCredential[] {
  const rows = db
    .prepare('SELECT * FROM webauthn_credentials WHERE user_id = ? ORDER BY created_at ASC')
    .all(userId) as WebAuthnCredentialRow[]
  return rows.map(toCredential)
}

export function findWebAuthnCredential(db: Db, credentialId: string): WebAuthnCredential | undefined {
  const row = db
    .prepare('SELECT * FROM webauthn_credentials WHERE credential_id = ?')
    .get(credentialId) as WebAuthnCredentialRow | undefined
  return row ? toCredential(row) : undefined
}

export function createWebAuthnCredential(
  db: Db,
  input: {
    id: string
    userId: string
    credentialId: string
    publicKey: string
    counter: number
    transports: string
    name: string
    now: number
  },
): WebAuthnCredential {
  db.prepare(
    `INSERT INTO webauthn_credentials
       (id, user_id, credential_id, public_key, counter, transports, name, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.id,
    input.userId,
    input.credentialId,
    input.publicKey,
    input.counter,
    input.transports,
    input.name,
    input.now,
  )
  return findWebAuthnCredential(db, input.credentialId) as WebAuthnCredential
}

export function updateWebAuthnCounter(
  db: Db,
  credentialId: string,
  counter: number,
  nowMs: number,
): void {
  db.prepare(
    'UPDATE webauthn_credentials SET counter = ?, last_used_at = ? WHERE credential_id = ?',
  ).run(counter, nowMs, credentialId)
}

export function deleteWebAuthnCredential(db: Db, id: string, userId: string): boolean {
  return (
    db.prepare('DELETE FROM webauthn_credentials WHERE id = ? AND user_id = ?').run(id, userId)
      .changes > 0
  )
}

export type WebAuthnChallenge = {
  id: string
  userId: string | null
  email: string | null
  kind: string
  challenge: string
  expiresAt: number
  createdAt: number
}

export function createWebAuthnChallenge(
  db: Db,
  input: {
    id: string
    userId?: string | null
    email?: string | null
    kind: 'register' | 'authenticate'
    challenge: string
    expiresAt: number
    now: number
  },
): void {
  db.transaction(() => {
    db.prepare('DELETE FROM webauthn_challenges WHERE expires_at < ?').run(input.now)
    db.prepare(
      `INSERT INTO webauthn_challenges (id, user_id, email, kind, challenge, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      input.id,
      input.userId ?? null,
      input.email ?? null,
      input.kind,
      input.challenge,
      input.expiresAt,
      input.now,
    )
  })()
}

export function consumeWebAuthnChallenge(
  db: Db,
  id: string,
  kind: 'register' | 'authenticate',
  nowMs: number,
): WebAuthnChallenge | undefined {
  const row = db
    .prepare('SELECT * FROM webauthn_challenges WHERE id = ? AND kind = ? AND expires_at >= ?')
    .get(id, kind, nowMs) as
    | {
        id: string
        user_id: string | null
        email: string | null
        kind: string
        challenge: string
        expires_at: number
        created_at: number
      }
    | undefined
  if (!row) return undefined
  db.prepare('DELETE FROM webauthn_challenges WHERE id = ?').run(id)
  return {
    id: row.id,
    userId: row.user_id,
    email: row.email,
    kind: row.kind,
    challenge: row.challenge,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  }
}
