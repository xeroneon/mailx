import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  bootstrap,
  createAccount,
  createSnooze,
  getMessageForUser,
  getSnooze,
  insertMessage,
  listAttachmentsForMessage,
  openDatabase,
  upsertFolder,
  upsertNotificationPrefs,
  upsertPushEndpoint,
  type Db,
} from '@mailx/db'
import { newId } from '@mailx/core'
import { buildApp } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'
import { pruneAttachmentCache } from '../src/mail/attachment-cache.ts'
import { PushNotifier } from '../src/mail/push.ts'
import { SnoozeEngine } from '../src/mail/snooze.ts'
import type { SnoozePushEvent } from '../src/mail/push.ts'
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
let nowMs = Date.UTC(2026, 11, 29, 18, 0, 0)
const origin = 'https://mail.xeroneon.dev'

class FakeGateway implements MailGateway {
  folders: RemoteFolder[] = []
  envelopes: Record<string, RemoteEnvelope[]> = {}
  bodies: Record<string, RemoteBody> = {}
  moves: Array<{ path: string; uid: number; destination: string }> = []
  fetchBodyCalls = 0
  failMoves = false

  async verifyLogin(): Promise<void> {}
  async listFolders(): Promise<RemoteFolder[]> {
    return this.folders.map((folder) => ({ ...folder }))
  }
  async fetchEnvelopes(_a: AccountCredentials, path: string, fromUid: number, toUid: number) {
    return (this.envelopes[path] ?? []).filter((e) => e.uid >= fromUid && e.uid <= toUid)
  }
  async fetchBody(_a: AccountCredentials, path: string, uid: number): Promise<RemoteBody | null> {
    this.fetchBodyCalls += 1
    return this.bodies[`${path}:${uid}`] ?? null
  }
  async setSeen(): Promise<void> {}
  async appendMessage(): Promise<{ uid: number | null }> {
    return { uid: null }
  }
  async deleteMessages(): Promise<void> {}
  async setFlagged(): Promise<void> {}
  async moveMessage(_a: AccountCredentials, path: string, uid: number, destinationPath: string) {
    if (this.failMoves) throw new Error('Zoho move failed')
    this.moves.push({ path, uid, destination: destinationPath })
  }
}

function env(uid: number, subject: string, messageId: string): RemoteEnvelope {
  return {
    uid,
    flags: [],
    sizeBytes: 100,
    internalDateMs: nowMs,
    messageId,
    inReplyTo: null,
    subject,
    from: [{ name: 'Alice', email: 'alice@example.com' }],
    to: [{ name: 'Owner', email: 'owner@example.com' }],
    cc: [],
    dateMs: nowMs,
  }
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

function seedMailbox(userId: string) {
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
  const snoozed = upsertFolder(db, {
    id: newId('fld'),
    accountId: account.id,
    name: 'Snoozed',
    path: 'Snoozed',
    role: 'snooze',
    now: nowMs,
  })
  gateway.folders = [
    {
      path: 'INBOX',
      name: 'INBOX',
      delimiter: '/',
      specialUse: null,
      uidValidity: 1,
      uidNext: 10,
      totalCount: 1,
      unreadCount: 1,
    },
    {
      path: 'Snoozed',
      name: 'Snoozed',
      delimiter: '/',
      specialUse: null,
      uidValidity: 2,
      uidNext: 5,
      totalCount: 1,
      unreadCount: 0,
    },
  ]
  return { account, inbox, snoozed }
}

function seedMessage(accountId: string, folderId: string, uid: number, subject: string, rfcId: string) {
  return insertMessage(db, {
    id: newId('msg'),
    accountId,
    folderId,
    uid,
    messageId: rfcId,
    subject,
    from: [{ name: 'Alice', email: 'alice@example.com' }],
    to: [{ name: 'Owner', email: 'owner@example.com' }],
    dateMs: nowMs,
    now: nowMs,
  }).message
}

beforeEach(() => {
  db = openDatabase(':memory:')
  bootstrap(db)
  nowMs = Date.UTC(2026, 11, 29, 18, 0, 0)
  dataDir = mkdtempSync(join(tmpdir(), 'mailx-m9-test-'))
  gateway = new FakeGateway()
  app = buildApp({
    config: loadConfig({
      MAILX_PUBLIC_URL: origin,
      MAILX_ALLOW_SIGNUP: 'true',
      MAILX_LOG_LEVEL: 'silent',
      MAILX_DATA_DIR: dataDir,
    }),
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

describe('M9 snooze custom time + return now', () => {
  it('accepts an explicit future until, stores subject/status, validates past/far times', async () => {
    const { cookie, userId } = await signUp()
    const { account, inbox } = seedMailbox(userId)
    const message = seedMessage(account.id, inbox.id, 7, 'Snooze me', '<snooze-test@example.com>')
    const until = new Date(nowMs + 2 * 60 * 60_000).toISOString()
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/messages/${message.id}/snooze`,
      headers: { cookie, origin },
      payload: { until },
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().data.snoozeUntil).toBe(until)
    expect(gateway.moves).toEqual([{ path: 'INBOX', uid: 7, destination: 'Snoozed' }])
    expect(getMessageForUser(db, message.id, userId)).toBeUndefined()

    const active = await app.inject({ method: 'GET', url: '/api/v1/snoozes', headers: { cookie } })
    expect(active.json().data.snoozes[0]).toMatchObject({
      returnPath: 'INBOX',
      subject: 'Snooze me',
      attempts: 0,
      lastError: null,
      failed: false,
    })

    // Past and far-future end up on the second seed message.
    const second = seedMessage(account.id, inbox.id, 8, 'Other', '<other@example.com>')
    for (const bad of [
      { until: new Date(nowMs - 60_000).toISOString() },
      { until: new Date(nowMs + 400 * 24 * 60 * 60_000).toISOString() },
      {},
    ]) {
      const r = await app.inject({
        method: 'POST',
        url: `/api/v1/messages/${second.id}/snooze`,
        headers: { cookie, origin },
        payload: bad,
      })
      expect(r.statusCode).toBe(400)
    }
  })

  it('Return now moves a Snoozed-folder message back and cancels its job', async () => {
    const { cookie, userId } = await signUp()
    const { account, inbox, snoozed } = seedMailbox(userId)
    const original = seedMessage(account.id, inbox.id, 7, 'Snooze me', '<snooze-test@example.com>')
    const snz = await app.inject({
      method: 'POST',
      url: `/api/v1/messages/${original.id}/snooze`,
      headers: { cookie, origin },
      payload: { minutes: 60 },
    })
    expect(snz.statusCode).toBe(200)

    // The synced copy now lives in Snoozed with uid 3.
    const inSnoozed = seedMessage(account.id, snoozed.id, 3, 'Snooze me', '<snooze-test@example.com>')
    gateway.envelopes.Snoozed = [env(3, 'Snooze me', '<snooze-test@example.com>')]

    const returned = await app.inject({
      method: 'POST',
      url: `/api/v1/messages/${inSnoozed.id}/unsnooze`,
      headers: { cookie, origin },
      payload: {},
    })
    expect(returned.statusCode).toBe(200)
    expect(returned.json().data).toEqual({ returned: true, folderId: inbox.id })
    expect(gateway.moves.at(-1)).toEqual({ path: 'Snoozed', uid: 3, destination: 'INBOX' })
    expect(getMessageForUser(db, inSnoozed.id, userId)).toBeUndefined()
    const after = await app.inject({ method: 'GET', url: '/api/v1/snoozes', headers: { cookie } })
    expect(after.json().data.snoozes).toEqual([])

    const notSnoozed = seedMessage(account.id, inbox.id, 9, 'Normal', '<normal@example.com>')
    const bad = await app.inject({
      method: 'POST',
      url: `/api/v1/messages/${notSnoozed.id}/unsnooze`,
      headers: { cookie, origin },
      payload: {},
    })
    expect(bad.statusCode).toBe(400)
  })
})

describe('M9 snooze retries + alerts', () => {
  it('retries with backoff, gives up at the cap with one failure alert, and pushes on success', async () => {
    const { userId } = await signUp()
    const { account } = seedMailbox(userId)
    const events: Array<{ type: string; event: SnoozePushEvent }> = []
    const notifier = {
      notifySnoozeReturned: async (event: SnoozePushEvent) => {
        events.push({ type: 'returned', event })
        return { sent: 1, failed: 0 }
      },
      notifySnoozeFailed: async (event: SnoozePushEvent) => {
        events.push({ type: 'failed', event })
        return { sent: 1, failed: 0 }
      },
    }
    gateway.envelopes.Snoozed = [
      env(3, 'Retry me', '<retry@example.com>'),
      env(4, 'Success me', '<success@example.com>'),
    ]
    const failing = createSnooze(db, {
      id: newId('snz'),
      userId,
      accountId: account.id,
      messageId: 'msg_old_fail',
      rfcMessageId: '<retry@example.com>',
      returnPath: 'INBOX',
      subject: 'Retry me',
      snoozeUntil: nowMs,
      now: nowMs,
    })
    const succeeding = createSnooze(db, {
      id: newId('snz'),
      userId,
      accountId: account.id,
      messageId: 'msg_old_ok',
      rfcMessageId: '<success@example.com>',
      returnPath: 'INBOX',
      subject: 'Success me',
      snoozeUntil: nowMs + 86_400_000,
      now: nowMs,
    })
    gateway.failMoves = true
    const engine = new SnoozeEngine({
      db,
      gateway,
      notifier,
      maxAttempts: 2,
      backoffMs: 1000,
      maxBackoffMs: 5000,
    })
    const first = await engine.sweep(nowMs)
    expect(first).toEqual({ restored: 0, failed: 1 })
    expect(getSnooze(db, failing.id)?.attempts).toBe(1)
    expect(getSnooze(db, failing.id)?.nextAttemptAt).toBe(nowMs + 1000)
    expect(getSnooze(db, failing.id)?.failedAt).toBeNull()
    // Not due again until the backoff elapses.
    expect((await engine.sweep(nowMs + 500)).failed).toBe(0)
    const second = await engine.sweep(nowMs + 1001)
    expect(second.failed).toBe(1)
    expect(getSnooze(db, failing.id)?.attempts).toBe(2)
    expect(getSnooze(db, failing.id)?.failedAt).toBe(nowMs + 1001)
    // No further retries after failure.
    expect((await engine.sweep(nowMs + 60 * 60_000)).failed).toBe(0)
    const failedEvents = events.filter((e) => e.type === 'failed')
    expect(failedEvents).toHaveLength(1)
    expect(failedEvents[0]!.event.subject).toBe('Retry me')
    expect(failedEvents[0]!.event.error).toContain('Zoho move failed')

    gateway.failMoves = false
    const restored = await engine.sweep(nowMs + 86_400_000)
    expect(restored).toEqual({ restored: 1, failed: 0 })
    expect(getSnooze(db, succeeding.id)?.failedAt).toBeNull()
    const returned = events.filter((e) => e.type === 'returned')
    expect(returned).toHaveLength(1)
    expect(returned[0]!.event.subject).toBe('Success me')
    expect(returned[0]!.event.messageId).toBe('msg_old_ok')
  })
})

describe('M9 snooze push payloads', () => {
  it('sends return/failure alerts (bypassing quiet hours) with delivery dedupe', async () => {
    const { userId } = await signUp()
    upsertPushEndpoint(db, {
      id: newId('pe'),
      userId,
      endpoint: 'https://ntfy.example/mailx-test',
      instance: 'm9-test',
      deviceName: 'Pixel 9',
      now: nowMs,
    })
    upsertNotificationPrefs(db, {
      userId,
      enabled: true,
      quietStart: '00:00',
      quietEnd: '23:59',
      now: nowMs,
    })
    const posts: Array<{ url: string; headers: Record<string, string>; body: Record<string, string> }> = []
    const notifier = new PushNotifier({
      db,
      timeoutMs: 1000,
      publicUrl: origin,
      timeZone: 'America/Los_Angeles',
      now: () => nowMs,
      fetchImpl: async (url, init) => {
        posts.push({
          url,
          headers: init?.headers ?? {},
          body: JSON.parse(init?.body ?? '{}') as Record<string, string>,
        })
        return { ok: true, status: 200 }
      },
    })
    const event = {
      userId,
      accountId: 'acc_1',
      jobId: 'snz_1',
      messageId: 'msg_new',
      subject: 'Quarterly invoice',
    }
    expect(await notifier.notifySnoozeReturned(event)).toEqual({ sent: 1, failed: 0 })
    expect(posts).toHaveLength(1)
    expect(posts[0]!.body).toMatchObject({
      title: 'Snoozed mail returned',
      message: 'Quarterly invoice',
      messageId: 'msg_new',
      url: `${origin}/?message=msg_new`,
    })
    expect(await notifier.notifySnoozeReturned(event)).toEqual({ sent: 0, failed: 0 })
    expect(posts).toHaveLength(1)

    const failEvent = { ...event, jobId: 'snz_2', messageId: '', error: 'Snoozed folder not found' }
    expect(await notifier.notifySnoozeFailed(failEvent)).toEqual({ sent: 1, failed: 0 })
    expect(posts[1]!.body.title).toBe('Snooze return failed')
    expect(posts[1]!.body.message).toContain('Quarterly invoice')
    expect(posts[1]!.body.message).toContain('Snoozed folder not found')
    expect(await notifier.notifySnoozeFailed(failEvent)).toEqual({ sent: 0, failed: 0 })
  })
})

describe('M9 attachment text search + cache pruning', () => {
  it('indexes text/HTML attachments for search, prunes binaries, and re-fetches on download', async () => {
    const { cookie, userId } = await signUp()
    const { account, inbox } = seedMailbox(userId)
    const message = seedMessage(account.id, inbox.id, 12, 'Files inside', '<files@example.com>')
    gateway.bodies[`INBOX:12`] = {
      text: 'Body mentions nothing special.',
      html: '<p>Body mentions nothing special.</p>',
      snippetSource: 'Files inside',
      attachments: [
        {
          filename: 'notes.txt',
          contentType: 'text/plain',
          sizeBytes: 21,
          content: Buffer.from('unicorn alpha secret'),
          contentId: null,
          partId: '1.2',
        },
        {
          filename: 'page.html',
          contentType: 'text/html',
          sizeBytes: 33,
          content: Buffer.from('<p>dragon <b>treasure</b></p>'),
          contentId: null,
          partId: '1.3',
        },
        {
          filename: 'photo.jpg',
          contentType: 'image/jpeg',
          sizeBytes: 4,
          content: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
          contentId: null,
          partId: '1.4',
        },
      ],
    }

    const detail = await app.inject({ method: 'GET', url: `/api/v1/messages/${message.id}`, headers: { cookie } })
    expect(detail.statusCode).toBe(200)
    expect(detail.json().data.message.attachments).toHaveLength(3)
    const attachments = listAttachmentsForMessage(db, message.id)
    const notes = attachments.find((att) => att.filename === 'notes.txt')!
    expect(notes.cachedAt).toBe(nowMs)
    expect(existsSync(notes.storedPath!)).toBe(true)

    const byText = await app.inject({ method: 'GET', url: '/api/v1/search?q=unicorn', headers: { cookie } })
    expect(byText.json().data.total).toBe(1)
    expect(byText.json().data.items[0].id).toBe(message.id)
    const byHtml = await app.inject({ method: 'GET', url: '/api/v1/search?q=treasure', headers: { cookie } })
    expect(byHtml.json().data.items).toHaveLength(1)
    const byFilename = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=page.html',
      headers: { cookie },
    })
    expect(byFilename.json().data.items).toHaveLength(1)
    const binaryNoise = await app.inject({ method: 'GET', url: '/api/v1/search?q=photo', headers: { cookie } })
    expect(binaryNoise.json().data.items).toHaveLength(1) // matches attachment filename

    // Force a prune of every cached binary.
    const pruned = pruneAttachmentCache({
      db,
      maxBytes: 0,
      maxAgeMs: 24 * 60 * 60 * 1000,
      nowMs,
    })
    expect(pruned.removed).toBe(3)
    expect(existsSync(notes.storedPath!)).toBe(false)
    expect(listAttachmentsForMessage(db, message.id).every((att) => att.storedPath === null)).toBe(true)

    // Attachment text survives binary pruning.
    const stillSearchable = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=unicorn',
      headers: { cookie },
    })
    expect(stillSearchable.json().data.items).toHaveLength(1)

    // Download re-fetches from IMAP and restores the same attachment cache file.
    const beforeCalls = gateway.fetchBodyCalls
    const download = await app.inject({
      method: 'GET',
      url: `/api/v1/attachments/${notes.id}`,
      headers: { cookie },
    })
    expect(download.statusCode).toBe(200)
    expect(download.body).toBe('unicorn alpha secret')
    expect(gateway.fetchBodyCalls).toBe(beforeCalls + 1)
    const refreshed = listAttachmentsForMessage(db, message.id).find((att) => att.id === notes.id)!
    expect(refreshed.storedPath).toBeTruthy()
    expect(existsSync(refreshed.storedPath!)).toBe(true)

    // Time-based expiry uses cachedAt.
    const aged = pruneAttachmentCache({
      db,
      maxBytes: 1024 * 1024,
      maxAgeMs: 10_000,
      nowMs: nowMs + 20_000,
    })
    expect(aged.removed).toBe(1)
    expect(listAttachmentsForMessage(db, message.id).find((att) => att.id === notes.id)?.storedPath).toBeNull()
  })
})
