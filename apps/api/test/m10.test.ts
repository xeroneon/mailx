import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  bootstrap,
  createAccount,
  getScheduledSend,
  listFolders,
  listMessages,
  openDatabase,
  upsertFolder,
  type Db,
} from '@mailx/db'
import { newId } from '@mailx/core'
import { buildApp } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'
import { parseRawMail } from '../src/mail/parse.ts'
import { parseMailArchive } from '../src/mail/mbox.ts'
import { ScheduledSendService } from '../src/mail/scheduled.ts'
import { SyncEngine } from '../src/mail/sync.ts'
import { totpCode, totpStep } from '../src/mfa.ts'
import type {
  AccountCredentials,
  MailGateway,
  RemoteBody,
  RemoteEnvelope,
  RemoteFolder,
} from '../src/mail/types.ts'

let db: Db
let app: FastifyInstance
let gateway: FakeGateway
let dataDir: string
let nowMs = Date.UTC(2027, 0, 5, 18, 0, 0)
const origin = 'https://mail.xeroneon.dev'

class FakeGateway implements MailGateway {
  folders: RemoteFolder[] = []
  envelopes: Record<string, RemoteEnvelope[]> = {}
  bodies: Record<string, RemoteBody> = {}
  moves: Array<{ path: string; uid: number; destination: string }> = []
  seen: Array<{ path: string; uid: number; seen: boolean }> = []
  flagged: Array<{ path: string; uid: number; flagged: boolean }> = []
  appended: Array<{ path: string; raw: Buffer; flags?: string[] }> = []
  createdFolders: string[] = []
  fetchBodyCalls = 0

  async verifyLogin(): Promise<void> {}
  async listFolders(): Promise<RemoteFolder[]> {
    return this.folders.map((folder) => ({ ...folder }))
  }
  async fetchEnvelopes(_a: AccountCredentials, path: string, fromUid: number, toUid: number) {
    return (this.envelopes[path] ?? []).filter((env) => env.uid >= fromUid && env.uid <= toUid)
  }
  async fetchBody(): Promise<RemoteBody | null> {
    this.fetchBodyCalls += 1
    return this.bodies['INBOX:1'] ?? null
  }
  async setSeen(_a: AccountCredentials, path: string, uid: number, seen: boolean) {
    this.seen.push({ path, uid, seen })
  }
  async appendMessage(_a: AccountCredentials, path: string, raw: Buffer, flags?: string[]) {
    this.appended.push({ path, raw, flags })
    return { uid: null }
  }
  async deleteMessages(): Promise<void> {}
  async setFlagged(_a: AccountCredentials, path: string, uid: number, flagged: boolean) {
    this.flagged.push({ path, uid, flagged })
  }
  async moveMessage(_a: AccountCredentials, path: string, uid: number, destinationPath: string) {
    this.moves.push({ path, uid, destination: destinationPath })
  }
  async createFolder(_a: AccountCredentials, path: string) {
    this.createdFolders.push(path)
    this.folders.push({
      path,
      name: path,
      delimiter: '/',
      specialUse: null,
      uidValidity: 99,
      uidNext: 1,
      totalCount: 0,
      unreadCount: 0,
    })
  }
}

function remoteFolder(path: string, name: string, uidNext = 1, totalCount = 0): RemoteFolder {
  return {
    path,
    name,
    delimiter: '/',
    specialUse: null,
    uidValidity: 1,
    uidNext,
    totalCount,
    unreadCount: 0,
  }
}

function envelope(uid: number, subject: string, fromEmail = 'alice@example.com'): RemoteEnvelope {
  return {
    uid,
    flags: [],
    sizeBytes: 100,
    internalDateMs: nowMs,
    messageId: `<m${uid}@example.com>`,
    inReplyTo: null,
    subject,
    from: [{ name: 'Alice', email: fromEmail }],
    to: [{ name: 'Owner', email: 'owner@example.com' }],
    cc: [],
    dateMs: nowMs,
  }
}

function makeConfig() {
  return loadConfig({
    MAILX_PUBLIC_URL: origin,
    MAILX_ALLOW_SIGNUP: 'true',
    MAILX_LOG_LEVEL: 'silent',
    MAILX_DATA_DIR: dataDir,
  })
}

async function signUp(): Promise<{ cookie: string; userId: string }> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/signup',
    headers: { origin },
    payload: { email: 'owner@example.com', password: 'long-enough-password', client: 'browser' },
  })
  expect(res.statusCode).toBe(201)
  const raw = res.headers['set-cookie']
  const cookie = String(Array.isArray(raw) ? raw[0] : raw).split(';')[0] ?? ''
  return { cookie, userId: res.json().data.user.id as string }
}

function seedAccount(userId: string) {
  const account = createAccount(db, {
    id: newId('acc'),
    userId,
    email: 'owner@example.com',
    displayName: 'Owner',
    imapHost: 'imap.zoho.com',
    imapPort: 993,
    smtpHost: 'smtp.zoho.com',
    smtpPort: 587,
    username: 'owner@example.com',
    password: 'secret-app-password',
    now: nowMs,
  })
  const inbox = upsertFolder(db, {
    id: newId('fld'),
    accountId: account.id,
    name: 'INBOX',
    path: 'INBOX',
    role: 'inbox',
    now: nowMs,
  })
  return { account, inbox }
}

beforeEach(() => {
  db = openDatabase(':memory:')
  bootstrap(db)
  nowMs = Date.UTC(2027, 0, 5, 18, 0, 0)
  dataDir = mkdtempSync(join(tmpdir(), 'mailx-m10-test-'))
  gateway = new FakeGateway()
  app = buildApp({
    config: makeConfig(),
    db,
    now: () => nowMs,
    logger: false,
    gateway,
  })
})

afterEach(async () => {
  await app?.close()
  rmSync(dataDir, { recursive: true, force: true })
})

describe('M10 custom folders + filters', () => {
  it('creates a custom Zoho folder through the gateway and shows it after sync', async () => {
    const { cookie, userId } = await signUp()
    const account = createAccount(db, {
      id: newId('acc'),
      userId,
      email: 'owner@example.com',
      displayName: 'Owner',
      imapHost: 'imap.zoho.com',
      imapPort: 993,
      smtpHost: 'smtp.zoho.com',
      smtpPort: 587,
      username: 'owner@example.com',
      password: 'secret-app-password',
      now: nowMs,
    })
    gateway.folders = [
      remoteFolder('INBOX', 'INBOX', 5, 0),
      remoteFolder('Sent', 'Sent', 2, 0),
    ]
    const engine = new SyncEngine({ db, gateway, now: () => nowMs })
    const appWithEngine = buildApp({
      config: makeConfig(),
      db,
      now: () => nowMs,
      logger: false,
      gateway,
      engine,
    })
    const res = await appWithEngine.inject({
      method: 'POST',
      url: '/api/v1/folders',
      headers: { cookie, origin },
      payload: { accountId: account.id, name: 'Projects' },
    })
    expect(res.statusCode).toBe(201)
    expect(res.json().data.created).toBe(true)
    expect(res.json().data.folderId).toBeTruthy()
    expect(gateway.createdFolders).toEqual(['Projects'])
    expect(listFolders(db, account.id).some((folder) => folder.name === 'Projects')).toBe(true)
    await appWithEngine.close()
    app = awaitApp()
  })

  it('validates filter rules and applies first matching rule to newly synced INBOX mail', async () => {
    const { cookie, userId } = await signUp()
    const { account } = await awaitSetupMailbox(userId)
    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/filters',
      headers: { cookie, origin },
      payload: { name: 'Empty' },
    })
    expect(bad.statusCode).toBe(400)

    const archive = await app.inject({
      method: 'POST',
      url: '/api/v1/filters',
      headers: { cookie, origin },
      payload: {
        name: 'Archive alerts',
        accountId: account.id,
        subjectContains: 'Delete me',
        actionMoveToPath: 'Archive',
      },
    })
    expect(archive.statusCode).toBe(201)
    const readRule = await app.inject({
      method: 'POST',
      url: '/api/v1/filters',
      headers: { cookie, origin },
      payload: {
        name: 'Silent read',
        accountId: account.id,
        subjectContains: 'Read me',
        actionMarkRead: true,
        actionStar: true,
      },
    })
    expect(readRule.statusCode).toBe(201)

    // Folder cursor already at 5: uids 5 and 6 are new incremental arrivals.
    const inboxLocal = listFolders(db, account.id).find((folder) => folder.path === 'INBOX')!
    db.prepare('UPDATE folders SET uid_next = ? WHERE id = ?').run(5, inboxLocal.id)
    gateway.folders = [
      remoteFolder('INBOX', 'INBOX', 7, 2),
      remoteFolder('Archive', 'Archive', 1, 0),
      remoteFolder('Trash', 'Trash', 1, 0),
      remoteFolder('Sent', 'Sent', 1, 0),
    ]
    gateway.envelopes.INBOX = [envelope(5, 'Delete me'), envelope(6, 'Read me')]
    const engine = new SyncEngine({ db, gateway, now: () => nowMs })
    await engine.syncAccount(account.id)
    expect(gateway.moves).toEqual([{ path: 'INBOX', uid: 5, destination: 'Archive' }])
    expect(gateway.seen).toEqual([{ path: 'INBOX', uid: 6, seen: true }])
    expect(gateway.flagged).toEqual([{ path: 'INBOX', uid: 6, flagged: true }])
    const inboxMessages = listMessages(db, { folderId: inboxLocal.id, limit: 50 })
    expect(inboxMessages.map((message) => message.subject)).toEqual(['Read me'])
    expect(inboxMessages[0]!.seen).toBe(true)
    expect(inboxMessages[0]!.starred).toBe(true)
    const listed = await app.inject({ method: 'GET', url: '/api/v1/filters', headers: { cookie } })
    expect(listed.json().data.filters).toHaveLength(2)
    const disabled = await app.inject({
      method: 'PATCH',
      url: `/api/v1/filters/${archive.json().data.filter.id}`,
      headers: { cookie, origin },
      payload: { enabled: false },
    })
    expect(disabled.json().data.filter.enabled).toBe(false)
    const deleted = await app.inject({
      method: 'DELETE',
      url: `/api/v1/filters/${archive.json().data.filter.id}`,
      headers: { cookie, origin },
    })
    expect(deleted.statusCode).toBe(200)
  })
})

// Helpers that reference the mutable app above need plain functions (vitest hoisting).
function awaitApp(): FastifyInstance {
  return buildApp({ config: makeConfig(), db, now: () => nowMs, logger: false, gateway })
}

async function awaitSetupMailbox(userId: string) {
  const { account, inbox } = seedAccount(userId)
  upsertFolder(db, {
    id: newId('fld'),
    accountId: account.id,
    name: 'Archive',
    path: 'Archive',
    role: 'archive',
    now: nowMs,
  })
  return { account, inbox }
}

describe('M10 mbox/eml import', () => {
  it('parses mbox separators/quoting and imports raw messages via uploaded file', async () => {
    const mbox = Buffer.from(
      [
        'From alice@example.com Mon Jan 05 10:00:00 2027',
        'From: Alice <alice@example.com>',
        'To: owner@example.com',
        'Subject: First import',
        'Message-ID: <imp1@example.com>',
        '',
        'Hello >not a separator',
        '>From Bob to preserve',
        '',
        'From bob@example.com Mon Jan 05 11:00:00 2027',
        'From: Bob <bob@example.com>',
        'To: owner@example.com',
        'Subject: Second import',
        'Message-ID: <imp2@example.com>',
        '',
        'Second body',
        '',
      ].join('\n'),
      'utf8',
    )
    const parsed = parseMailArchive(mbox, 'archive.mbox')
    expect(parsed.messages).toHaveLength(2)
    expect(parsed.messages[0]!.toString()).toContain('From Bob to preserve')
    expect(parsed.messages[0]!.toString()).not.toContain('>From Bob')
    const eml = parseMailArchive(Buffer.from('Subject: One\n\nbody'), 'one.eml')
    expect(eml.messages).toHaveLength(1)

    const { cookie, userId } = await signUp()
    const { account, inbox } = seedAccount(userId)
    const upload = await app.inject({
      method: 'POST',
      url: `/api/v1/uploads?filename=archive.mbox&type=message%2Frfc822`,
      headers: { cookie, origin, 'content-type': 'application/octet-stream' },
      payload: mbox,
    })
    expect(upload.statusCode).toBe(201)
    const uploadId = upload.json().data.upload.id as string
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/import/mail',
      headers: { cookie, origin },
      payload: { uploadId, accountId: account.id, folderId: inbox.id },
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().data).toMatchObject({ imported: 2, failed: 0, folderId: inbox.id })
    expect(gateway.appended).toHaveLength(2)
    expect(gateway.appended[0]!.path).toBe('INBOX')
    expect(gateway.appended[0]!.raw.toString()).toContain('First import')
    expect(gateway.appended[1]!.raw.toString()).toContain('Second import')
  })
})

describe('M10 rich HTML + inline images', () => {
  it('sends sanitized HTML with cid inline attachment and preserves cid on parse', async () => {
    const { cookie, userId } = await signUp()
    const { account } = seedAccount(userId)
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
    const upload = await app.inject({
      method: 'POST',
      url: '/api/v1/uploads?filename=logo.png&type=image%2Fpng',
      headers: { cookie, origin, 'content-type': 'application/octet-stream' },
      payload: png,
    })
    const sentRaw: Buffer[] = []
    const richApp = buildApp({
      config: makeConfig(),
      db,
      now: () => nowMs,
      logger: false,
      gateway,
      sendRaw: async (_a, raw) => {
        sentRaw.push(raw)
      },
    })
    gateway.folders = [
      remoteFolder('INBOX', 'INBOX', 1, 0),
      remoteFolder('Sent', 'Sent', 10, 0),
    ]
    const res = await richApp.inject({
      method: 'POST',
      url: '/api/v1/messages/send',
      headers: { cookie, origin },
      payload: {
        accountId: account.id,
        to: 'friend@example.com',
        subject: 'Rich hello',
        text: '',
        html: '<p>Hello <b>world</b><script>alert(1)</script><img src="cid:logo1"><img src="https://tracker.example/x.png"></p>',
        attachments: [{ uploadId: upload.json().data.upload.id, contentId: 'logo1' }],
      },
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().data).toEqual({ sent: true, savedToSent: true })
    expect(sentRaw).toHaveLength(1)
    const rawText = sentRaw[0]!.toString('utf8')
    expect(rawText).toContain('multipart/related')
    expect(rawText).toContain('Content-ID: <logo1>')
    expect(rawText).toContain('Hello <b>world</b>')
    expect(rawText).not.toContain('script')
    expect(rawText).not.toContain('tracker.example')
    const reused = parseRawMail(sentRaw[0]!)
    const body = await reused
    expect(body.html).toContain('cid:logo1')
    expect(body.attachments.some((att) => att.contentId === 'logo1')).toBe(true)
    await richApp.close()
  })

  it('serializes inline cid images to authenticated attachment URLs in message detail', async () => {
    const { cookie, userId } = await signUp()
    const { account, inbox } = seedMailboxWithMessage(userId)
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 8, 9])
    gateway.bodies['INBOX:1'] = {
      text: 'Inline mail',
      html: '<p>Inline mail<img src="cid:promo"></p>',
      snippetSource: 'Inline mail',
      attachments: [
        {
          filename: 'promo.png',
          contentType: 'image/png',
          sizeBytes: png.length,
          content: png,
          contentId: 'promo',
          partId: null,
        },
      ],
    }
    const detail = await app.inject({
      method: 'GET',
      url: `/api/v1/messages/${inbox.messageId}`,
      headers: { cookie },
    })
    expect(detail.statusCode).toBe(200)
    const message = detail.json().data.message
    expect(message.bodyHtml).toMatch(
      new RegExp(`/api/v1/attachments/${message.attachments[0].id}\\?inline=1`),
    )
    expect(message.bodyHtml).not.toContain('cid:promo')
    expect(account.id).toBeTruthy()
  })
})

function seedMailboxWithMessage(userId: string) {
  const { account, inbox } = seedAccount(userId)
  const message = db
    .prepare(
      `INSERT INTO messages (id, account_id, folder_id, uid, message_id, subject, from_json, to_json, date_ms, created_at, updated_at)
       VALUES (?, ?, ?, 1, '<inline@example.com>', 'Inline', '[]', '[]', ?, ?, ?)`,
    )
    .run(newId('msg'), account.id, inbox.id, nowMs, nowMs, nowMs)
  void message
  const row = db
    .prepare('SELECT id FROM messages WHERE folder_id = ? AND uid = 1')
    .get(inbox.id) as { id: string }
  return { account, inbox: { ...inbox, messageId: row.id } }
}

describe('M10 undo-send + scheduled send', () => {
  it('queues with undoSeconds, cancels, delivers due scheduled mail once, and retries failures', async () => {
    const { cookie, userId } = await signUp()
    const { account } = await awaitSetupMailbox(userId)
    gateway.folders = [
      remoteFolder('INBOX', 'INBOX', 1, 0),
      remoteFolder('Sent', 'Sent', 2, 0),
    ]
    const sends: Buffer[] = []
    let failNext = 0
    const service = new ScheduledSendService({
      db,
      gateway,
      dataDir,
      now: () => nowMs,
      sendRaw: async (_a, raw) => {
        if (failNext > 0) {
          failNext -= 1
          throw new Error('temporary SMTP down')
        }
        sends.push(raw)
      },
      maxRetries: 1,
      retryDelayMs: 1000,
    })
    const schedApp = buildApp({
      config: makeConfig(),
      db,
      now: () => nowMs,
      logger: false,
      gateway,
      scheduled: service,
      sendRaw: async () => {
        throw new Error('immediate not expected')
      },
    })
    // Undo-send window: queued, not sent.
    const undo = await schedApp.inject({
      method: 'POST',
      url: '/api/v1/messages/send',
      headers: { cookie, origin },
      payload: {
        accountId: account.id,
        to: 'friend@example.com',
        subject: 'Undo me',
        text: 'Hello',
        undoSeconds: 5,
      },
    })
    expect(undo.statusCode).toBe(200)
    expect(undo.json().data.sent).toBe(false)
    expect(undo.json().data.scheduled).toBe(true)
    const undoId = undo.json().data.scheduledId as string
    expect(undo.json().data).toEqual({
      sent: false,
      scheduled: true,
      scheduledId: expect.any(String),
      scheduledFor: new Date(nowMs + 5000).toISOString(),
      undoSeconds: 5,
    })
    const list1 = await schedApp.inject({
      method: 'GET',
      url: '/api/v1/scheduled-sends',
      headers: { cookie },
    })
    expect(list1.json().data.sends.map((s: { id: string }) => s.id)).toEqual([undoId])
    expect(await service.sweep(nowMs + 4999)).toEqual({ sent: 0, failed: 0, retried: 0 })
    const cancel = await schedApp.inject({
      method: 'DELETE',
      url: `/api/v1/scheduled-sends/${undoId}`,
      headers: { cookie, origin },
    })
    expect(cancel.statusCode).toBe(200)
    expect(await service.sweep(nowMs + 5000)).toEqual({ sent: 0, failed: 0, retried: 0 })

    // Future scheduled send delivers at scheduledFor, not before.
    const at = nowMs + 60_000
    const scheduled = await schedApp.inject({
      method: 'POST',
      url: '/api/v1/messages/send',
      headers: { cookie, origin },
      payload: {
        accountId: account.id,
        to: 'friend@example.com',
        subject: 'Later',
        text: 'Scheduled body',
        scheduledAt: new Date(at).toISOString(),
      },
    })
    expect(scheduled.statusCode).toBe(200)
    expect(scheduled.json().data.scheduledFor).toBe(new Date(at).toISOString())
    expect(await service.sweep(at - 1)).toEqual({ sent: 0, failed: 0, retried: 0 })
    expect(await service.sweep(at)).toEqual({ sent: 1, failed: 0, retried: 0 })
    expect(sends).toHaveLength(1)
    expect(sends[0]!.toString()).toContain('Scheduled body')
    expect(await service.sweep(at + 10_000)).toEqual({ sent: 0, failed: 0, retried: 0 })
    expect(gateway.appended.length).toBeGreaterThanOrEqual(1)
    expect(gateway.appended[0]!.path).toBe('Sent')

    // Failure: one retry then success.
    failNext = 1
    const retryId = await queueViaService(schedApp, cookie, account.id, 'Retry me', at + 120_000)
    expect(await service.sweep(at + 120_000)).toEqual({ sent: 0, failed: 0, retried: 1 })
    expect(getScheduledSend(db, retryId)?.attempts).toBe(1)
    expect(getScheduledSend(db, retryId)?.status).toBe('pending')
    expect((await service.sweep(at + 120_999)).retried).toBe(0)
    expect(await service.sweep(at + 121_000)).toEqual({ sent: 1, failed: 0, retried: 0 })
    expect(sends.length).toBe(2)

    // Permanent failure marks failed and lists for retry.
    failNext = 3
    const failId = await queueViaService(schedApp, cookie, account.id, 'Fail me', at + 300_000)
    expect((await service.sweep(at + 300_000)).retried).toBe(1)
    expect(await service.sweep(at + 301_000)).toEqual({ sent: 0, failed: 1, retried: 0 })
    expect(getScheduledSend(db, failId)?.status).toBe('failed')
    const listFailed = await schedApp.inject({
      method: 'GET',
      url: '/api/v1/scheduled-sends',
      headers: { cookie },
    })
    expect(listFailed.json().data.sends.map((s: { status: string }) => s.status)).toEqual(['failed'])
    failNext = 0
    const retried = await schedApp.inject({
      method: 'POST',
      url: `/api/v1/scheduled-sends/${failId}/retry`,
      headers: { cookie, origin },
    })
    expect(retried.statusCode).toBe(200)
    expect(await service.sweep(at + 302_000)).toEqual({ sent: 1, failed: 0, retried: 0 })
    await schedApp.close()
  })
})

async function queueViaService(
  schedApp: FastifyInstance,
  cookie: string,
  accountId: string,
  subject: string,
  scheduledFor: number,
): Promise<string> {
  const res = await schedApp.inject({
    method: 'POST',
    url: '/api/v1/messages/send',
    headers: { cookie, origin },
    payload: {
      accountId,
      to: 'friend@example.com',
      subject,
      text: subject,
      scheduledAt: new Date(scheduledFor).toISOString(),
    },
  })
  expect(res.statusCode).toBe(200)
  return res.json().data.scheduledId as string
}

describe('M10 2FA + passkeys', () => {
  it('enrolls TOTP, requires second factor, accepts TOTP/recovery once, disables', async () => {
    const { cookie, userId } = await signUp()
    expect(userId).toBeTruthy()
    const setup = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/2fa/setup',
      headers: { cookie, origin },
      payload: {},
    })
    expect(setup.statusCode).toBe(200)
    const secret = setup.json().data.secret as string
    expect(setup.json().data.otpauthUri).toContain('otpauth://totp/MailX:')
    const step = totpStep(nowMs)
    const wrong = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/2fa/enable',
      headers: { cookie, origin },
      payload: { code: '000000' },
    })
    expect(wrong.statusCode).toBe(400)
    const enabled = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/2fa/enable',
      headers: { cookie, origin },
      payload: { code: totpCode(secret, step) },
    })
    expect(enabled.statusCode).toBe(200)
    const codes = enabled.json().data.recoveryCodes as string[]
    expect(codes).toHaveLength(8)
    expect(totpCode(secret, step)).not.toBe('000000')

    const noCode = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin },
      payload: { email: 'owner@example.com', password: 'long-enough-password' },
    })
    expect(noCode.statusCode).toBe(401)
    expect(noCode.json().error.code).toBe('two_factor_required')
    const badCode = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin },
      payload: { email: 'owner@example.com', password: 'long-enough-password', totp: '123456' },
    })
    if (totpCode(secret, step) !== '123456') {
      expect(badCode.statusCode).toBe(401)
      expect(badCode.json().error.code).toBe('invalid_two_factor')
    }
    const nextStep = step + 1
    const withTotp = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin },
      payload: {
        email: 'owner@example.com',
        password: 'long-enough-password',
        totp: totpCode(secret, nextStep),
      },
    })
    expect(withTotp.statusCode).toBe(200)
    const replay = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin },
      payload: {
        email: 'owner@example.com',
        password: 'long-enough-password',
        totp: totpCode(secret, nextStep),
      },
    })
    expect(replay.statusCode).toBe(401)
    expect(replay.json().error.code).toBe('invalid_two_factor')
    const recovery = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin },
      payload: {
        email: 'owner@example.com',
        password: 'long-enough-password',
        recoveryCode: codes[0],
      },
    })
    expect(recovery.statusCode).toBe(200)
    const reusedRecovery = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin },
      payload: {
        email: 'owner@example.com',
        password: 'long-enough-password',
        recoveryCode: codes[0],
      },
    })
    expect(reusedRecovery.statusCode).toBe(401)
    const status = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/mfa',
      headers: { cookie },
    })
    expect(status.json().data).toMatchObject({ totpEnabled: true, recoveryCodesRemaining: 7 })
    const disabled = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/2fa/disable',
      headers: { cookie, origin },
      payload: { code: codes[1] },
    })
    expect(disabled.statusCode).toBe(200)
    const statusAfter = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/mfa',
      headers: { cookie },
    })
    expect(statusAfter.json().data.totpEnabled).toBe(false)
  })

  it('issues passkey registration/auth challenges and rejects invalid assertions', async () => {
    const { cookie, userId } = await signUp()
    expect(userId).toBeTruthy()
    const options = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/passkeys/register/options',
      headers: { cookie, origin },
      payload: {},
    })
    expect(options.statusCode).toBe(200)
    expect(options.json().data.options.challenge).toBeTruthy()
    expect(options.json().data.options.rp.id).toBe('mail.xeroneon.dev')
    const badVerify = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/passkeys/register/verify',
      headers: { cookie, origin },
      payload: {
        challengeId: options.json().data.challengeId,
        credential: { id: 'bogus', type: 'public-key' },
      },
    })
    expect(badVerify.statusCode).toBe(400)
    const loginOpts = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/passkeys/login/options',
      headers: { origin },
      payload: { email: 'owner@example.com' },
    })
    expect(loginOpts.statusCode).toBe(400)
    const status = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/mfa',
      headers: { cookie },
    })
    expect(status.json().data.passkeys).toEqual([])
  })
})
