import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { bootstrap, openDatabase, type Db } from '@mailx/db'
import { buildApp } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'
import { SyncEngine } from '../src/mail/sync.ts'
import type {
  AccountCredentials,
  MailGateway,
  RemoteBody,
  RemoteEnvelope,
  RemoteFolder,
} from '../src/mail/types.ts'

type FakeFolder = RemoteFolder
type FakeStore = {
  folders: FakeFolder[]
  envelopes: Record<string, RemoteEnvelope[]>
  bodies: Record<string, RemoteBody | null>
  statusByUid?: Record<string, Map<number, boolean>>
}

class FakeGateway implements MailGateway {
  verifyCalls = 0
  failVerify = false
  bodyFetches: string[] = []
  seenCalls: Array<{ path: string; uid: number; seen: boolean }> = []
  folderCalls = 0
  envelopeRanges: Array<{ path: string; from: number; to: number }> = []
  store: FakeStore = { folders: [], envelopes: {}, bodies: {} }

  async verifyLogin(_account: AccountCredentials): Promise<void> {
    this.verifyCalls += 1
    if (this.failVerify) throw new Error('AUTHENTICATIONFAILED')
  }

  async listFolders(_account: AccountCredentials): Promise<RemoteFolder[]> {
    this.folderCalls += 1
    return this.store.folders.map((f) => ({ ...f }))
  }

  async fetchEnvelopes(
    _account: AccountCredentials,
    path: string,
    fromUid: number,
    toUid: number,
  ): Promise<RemoteEnvelope[]> {
    this.envelopeRanges.push({ path, from: fromUid, to: toUid })
    const list = this.store.envelopes[path] ?? []
    return list.filter((e) => e.uid >= fromUid && e.uid <= toUid)
  }

  async fetchBody(
    _account: AccountCredentials,
    path: string,
    uid: number,
  ): Promise<RemoteBody | null> {
    this.bodyFetches.push(`${path}:${uid}`)
    return this.store.bodies[`${path}:${uid}`] ?? null
  }

  async setSeen(_account: AccountCredentials, path: string, uid: number, seen: boolean) {
    this.seenCalls.push({ path, uid, seen })
  }

  appended: Array<{ path: string; raw: Buffer; flags: string[] }> = []
  deleted: Array<{ path: string; uids: number[] }> = []

  async appendMessage(
    _account: AccountCredentials,
    path: string,
    raw: Buffer,
    flags: string[] = [],
  ): Promise<{ uid: number | null }> {
    this.appended.push({ path, raw, flags })
    return { uid: 900 }
  }

  async deleteMessages(_account: AccountCredentials, path: string, uids: number[]): Promise<void> {
    this.deleted.push({ path, uids })
  }

  flaggedCalls: Array<{ path: string; uid: number; flagged: boolean }> = []
  movedCalls: Array<{ path: string; uid: number; destinationPath: string }> = []

  async setFlagged(_account: AccountCredentials, path: string, uid: number, flagged: boolean): Promise<void> {
    this.flaggedCalls.push({ path, uid, flagged })
  }

  async moveMessage(
    _account: AccountCredentials,
    path: string,
    uid: number,
    destinationPath: string,
  ): Promise<void> {
    this.movedCalls.push({ path, uid, destinationPath })
  }
}

function env(uid: number, subject: string, overrides: Partial<RemoteEnvelope> = {}): RemoteEnvelope {
  return {
    uid,
    flags: [],
    sizeBytes: 1000 + uid,
    internalDateMs: Date.UTC(2026, 11, 20, 10, uid),
    messageId: `<msg${uid}@example.com>`,
    inReplyTo: null,
    subject,
    from: [{ name: 'Sender', email: `sender${uid}@example.com` }],
    to: [{ name: 'Xeroneon', email: 'xeroneon@xeroneon.dev' }],
    cc: [],
    dateMs: Date.UTC(2026, 11, 20, 10, uid),
    ...overrides,
  }
}

let db: Db
let app: FastifyInstance
let gateway: FakeGateway
let engine: SyncEngine
let dataDir: string
let nowMs = Date.UTC(2026, 11, 25, 20, 0, 0)
let counter = 0
let sentCalls: Array<{ raw: Buffer; envelope: { from: string; to: string[] } }> = []
let failSend = false
let autoSaveToSent = false

function makeApp() {
  const config = loadConfig({
    MAILX_PUBLIC_URL: 'http://localhost:3300',
    MAILX_ALLOW_SIGNUP: 'true',
    MAILX_LOG_LEVEL: 'silent',
    MAILX_DATA_DIR: dataDir,
  })
  sentCalls = []
  failSend = false
  autoSaveToSent = false
  engine = new SyncEngine({ db, gateway, now: () => nowMs, initialLimit: 50 })
  app = buildApp({
    config,
    db,
    now: () => nowMs,
    logger: false,
    gateway,
    engine,
    sendRaw: async (_account, raw, envelope) => {
      if (failSend) throw new Error('SMTP rejected')
      sentCalls.push({ raw, envelope })
      if (autoSaveToSent) {
        const rawText = raw.toString('utf8')
        const subject = /^Subject:\s*(.*)$/im.exec(rawText)?.[1]?.trim() ?? 'Sent'
        const messageId = /^Message-ID:\s*(<[^>]+>)/im.exec(rawText)?.[1] ?? '<sent@example.com>'
        const sent = gateway.store.folders.find((folder) => folder.path === 'Sent')
        if (sent) {
          sent.uidNext = (sent.uidNext ?? 1) + 1
          gateway.store.envelopes.Sent?.push(
            env((sent.uidNext ?? 2) - 1, subject, { messageId, flags: ['\\Seen'] }),
          )
        }
      }
    },
  })
  return { config, engine }
}

async function signup(email = 'owner@example.com'): Promise<{ cookie: string }> {
  counter += 1
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/signup',
    payload: { email, password: 'long-enough-password', displayName: 'Owner' },
  })
  expect(res.statusCode).toBe(201)
  const raw = res.headers['set-cookie']
  const value = Array.isArray(raw) ? String(raw[0]) : String(raw ?? '')
  return { cookie: value.split(';')[0] ?? '' }
}

async function connect(cookie: string, email = 'xeroneon@xeroneon.dev', password = 'zoho-app-password') {
  return app.inject({
    method: 'POST',
    url: '/api/v1/accounts',
    headers: { cookie, origin: 'http://localhost:3300', host: 'localhost:3300' },
    payload: { email, password },
  })
}

beforeEach(() => {
  nowMs = Date.UTC(2026, 11, 25, 20, 0, 0)
  db = openDatabase(':memory:')
  bootstrap(db)
  dataDir = mkdtempSync(join(tmpdir(), 'mailx-api-test-'))
  gateway = new FakeGateway()
  gateway.store = {
    folders: [
      {
        path: 'INBOX',
        name: 'INBOX',
        delimiter: '/',
        specialUse: null,
        uidValidity: 10,
        uidNext: 4,
        totalCount: 3,
        unreadCount: 2,
      },
      {
        path: 'Notification',
        name: 'Notification',
        delimiter: '/',
        specialUse: null,
        uidValidity: 20,
        uidNext: 3,
        totalCount: 2,
        unreadCount: 0,
      },
      {
        path: 'Sent',
        name: 'Sent',
        delimiter: '/',
        specialUse: null,
        uidValidity: 30,
        uidNext: 2,
        totalCount: 1,
        unreadCount: 0,
      },
    ],
    envelopes: {
      INBOX: [
        env(1, 'Older note', { flags: ['\\Seen'] }),
        env(2, 'Appointment confirmation'),
        env(3, 'Latest invoice', { flags: ['\\Seen', '\\Flagged'] }),
      ],
      Notification: [env(1, 'Order shipped'), env(2, 'Security alert')],
      Sent: [env(1, 'Re: hello', { flags: ['\\Seen'] })],
    },
    bodies: {
      'INBOX:2': {
        text: 'Your appointment is confirmed for Friday at 9:00 AM.',
        html: '<p>Your appointment is <b>confirmed</b> for Friday.</p>',
        attachments: [
          {
            filename: 'visit-summary.pdf',
            contentType: 'application/pdf',
            sizeBytes: 12,
            content: Buffer.from('%PDF-1.4 test'),
            contentId: null,
            partId: null,
          },
        ],
        snippetSource: 'Your appointment is confirmed for Friday at 9:00 AM.',
      },
    },
  }
  makeApp()
})

afterEach(async () => {
  await app?.close()
  rmSync(dataDir, { recursive: true, force: true })
})

describe('account connect', () => {
  it('verifies IMAP login, stores the account without leaking the password, and starts sync', async () => {
    const { cookie } = await signup()
    const res = await connect(cookie)
    expect(res.statusCode).toBe(201)
    const body = res.json()
    expect(body.ok).toBe(true)
    expect(body.data.account.email).toBe('xeroneon@xeroneon.dev')
    expect(body.data.account.imapHost).toBe('imap.zoho.com')
    expect(body.data.account.imapPort).toBe(993)
    expect(body.data.account.smtpHost).toBe('smtp.zoho.com')
    expect(JSON.stringify(body)).not.toContain('zoho-app-password')
    expect(JSON.stringify(body)).not.toContain('password')
    expect(gateway.verifyCalls).toBe(1)

    await engine.syncAccount(body.data.account.id)

    const list = await app.inject({ method: 'GET', url: '/api/v1/accounts', headers: { cookie } })
    expect(list.statusCode).toBe(200)
    expect(list.json().data.accounts).toHaveLength(1)
    expect(JSON.stringify(list.json())).not.toContain('zoho-app-password')
    expect(list.json().data.accounts[0].lastSyncAt).not.toBeNull()
  })

  it('rejects a failed IMAP login and invalid input without creating an account', async () => {
    const { cookie } = await signup()
    gateway.failVerify = true
    const bad = await connect(cookie, 'xeroneon@xeroneon.dev', 'wrong-password')
    expect(bad.statusCode).toBe(400)
    expect(bad.json().error.message).toMatch(/app-specific password/i)
    gateway.failVerify = false

    const badEmail = await connect(cookie, 'not-an-email', 'x')
    expect(badEmail.statusCode).toBe(400)

    const list = await app.inject({ method: 'GET', url: '/api/v1/accounts', headers: { cookie } })
    expect(list.json().data.accounts).toHaveLength(0)
  })

  it('updates an existing account instead of duplicating it', async () => {
    const { cookie } = await signup()
    const first = await connect(cookie)
    const second = await connect(cookie, 'xeroneon@xeroneon.dev', 'new-app-password')
    expect(second.statusCode).toBe(201)
    const list = await app.inject({ method: 'GET', url: '/api/v1/accounts', headers: { cookie } })
    expect(list.json().data.accounts).toHaveLength(1)
    expect(second.json().data.account.id).toBe(first.json().data.account.id)
  })
})

describe('sync + read routes', () => {
  async function setupSynced() {
    const { cookie } = await signup()
    const res = await connect(cookie)
    const accountId = res.json().data.account.id as string
    await engine.syncAccount(accountId)
    return { cookie, accountId }
  }

  it('syncs all Zoho folders with roles/counters and sorted order', async () => {
    const { cookie, accountId } = await setupSynced()
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/accounts/${accountId}/folders`,
      headers: { cookie },
    })
    expect(res.statusCode).toBe(200)
    const folders = res.json().data.folders
    expect(folders.map((f: { path: string }) => f.path)).toEqual(['INBOX', 'Notification', 'Sent'])
    expect(folders.map((f: { role: string }) => f.role)).toEqual(['inbox', 'notification', 'sent'])
    expect(folders[0].unreadCount).toBe(2)
    expect(folders[0].totalCount).toBe(3)
    expect(folders[0].lastSyncedAt).toBe(new Date(nowMs).toISOString())

    // Initial sync fetched newest UIDs bounded by initialLimit and stored envelopes.
    const inbox = folders[0]
    const list = await app.inject({
      method: 'GET',
      url: `/api/v1/folders/${inbox.id}/messages`,
      headers: { cookie },
    })
    expect(list.statusCode).toBe(200)
    const data = list.json().data
    expect(data.total).toBe(3)
    expect(data.items.map((m: { subject: string }) => m.subject)).toEqual([
      'Latest invoice',
      'Appointment confirmation',
      'Older note',
    ])
    expect(data.items[1].from).toEqual([{ name: 'Sender', email: 'sender2@example.com' }])
    expect(data.items[0]).toMatchObject({ seen: true, starred: true, hasAttachments: false })
    expect(data.items[1].seen).toBe(false)
  })

  it('searches mail with FTS text and operators', async () => {
    const { cookie } = await setupSynced()
    const headers = { cookie }
    const text = await app.inject({ method: 'GET', url: '/api/v1/search?q=invoice', headers })
    expect(text.statusCode).toBe(200)
    expect(text.json().data.items.map((m: { subject: string }) => m.subject)).toContain('Latest invoice')

    const subject = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=subject:Appointment',
      headers,
    })
    expect(subject.statusCode).toBe(200)
    expect(subject.json().data.items[0].subject).toBe('Appointment confirmation')

    const from = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=from:sender2@example.com+in:inbox',
      headers,
    })
    expect(from.statusCode).toBe(200)
    expect(from.json().data.items).toHaveLength(1)
    expect(from.json().data.items[0].subject).toBe('Appointment confirmation')

    const unread = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=is:unread+in:inbox',
      headers,
    })
    expect(unread.statusCode).toBe(200)
    expect(unread.json().data.items.map((m: { subject: string }) => m.subject)).toEqual([
      'Appointment confirmation',
    ])

    const missing = await app.inject({ method: 'GET', url: '/api/v1/search', headers })
    expect(missing.statusCode).toBe(400)
    const operatorOnly = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=is:read',
      headers,
    })
    expect(operatorOnly.statusCode).toBe(400)
  })

  it('emits new-mail events for unseen incremental mail in inbox and sorted folders only', async () => {
    const { accountId } = await setupSynced()
    const events: Array<{ messageId: string; senderName: string; subject: string }> = []
    const pushEngine = new SyncEngine({
      db,
      gateway,
      now: () => nowMs,
      initialLimit: 50,
      onNewMail: (batch) => {
        events.push(...batch)
      },
    })
    // A second sync with no new mail must not emit anything (initial sync is silent).
    await pushEngine.syncAccount(accountId)
    expect(events).toHaveLength(0)

    const inbox = gateway.store.folders.find((folder) => folder.path === 'INBOX') as FakeFolder
    inbox.uidNext = 5
    inbox.totalCount = 4
    inbox.unreadCount = 3
    ;(gateway.store.envelopes.INBOX ??= []).push(
      env(4, 'Fresh inbox note', {
        from: [{ name: 'Alice', email: 'alice@example.com' }],
        flags: [],
      }),
    )
    await pushEngine.syncAccount(accountId)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ senderName: 'Alice', subject: 'Fresh inbox note' })
    expect(events[0]!.messageId).toMatch(/^msg_/)

    // Zoho routes forwarded/incoming mail server-side into Notification and
    // Newsletter (and custom folders), so those folders must notify too.
    const notification = gateway.store.folders.find(
      (folder) => folder.path === 'Notification',
    ) as FakeFolder
    notification.uidNext = 4
    notification.totalCount = 3
    notification.unreadCount = 1
    ;(gateway.store.envelopes.Notification ??= []).push(
      env(3, 'Statement notification from your doctor', {
        from: [{ name: 'Valley ENT', email: 'no-reply@example.com' }],
        flags: [],
      }),
    )
    // Sent mail is never a reason to notify, even if somehow unseen.
    const sent = gateway.store.folders.find((folder) => folder.path === 'Sent') as FakeFolder
    sent.uidNext = 3
    sent.totalCount = 2
    ;(gateway.store.envelopes.Sent ??= []).push(env(2, 'Sent note', { flags: [] }))
    await pushEngine.syncAccount(accountId)
    expect(events).toHaveLength(2)
    expect(events[1]).toMatchObject({
      senderName: 'Valley ENT',
      subject: 'Statement notification from your doctor',
    })
  })

  it('updates flags, moves/archives and trashes messages', async () => {
    gateway.store.folders.push(
      {
        path: 'Archive',
        name: 'Archive',
        delimiter: '/',
        specialUse: '\\Archive',
        uidValidity: 50,
        uidNext: 1,
        totalCount: 0,
        unreadCount: 0,
      },
      {
        path: 'Trash',
        name: 'Trash',
        delimiter: '/',
        specialUse: '\\Trash',
        uidValidity: 60,
        uidNext: 1,
        totalCount: 0,
        unreadCount: 0,
      },
      {
        path: 'Notification',
        name: 'Notification',
        delimiter: '/',
        specialUse: null,
        uidValidity: 20,
        uidNext: 3,
        totalCount: 2,
        unreadCount: 0,
      },
    )
    // Remove duplicate Notification pushed above if store already had one.
    const seenPaths = new Set<string>()
    gateway.store.folders = gateway.store.folders.filter((folder) => {
      if (seenPaths.has(folder.path)) return false
      seenPaths.add(folder.path)
      return true
    })
    const { cookie, accountId } = await setupSynced()
    const headers = { cookie, origin: 'http://localhost:3300', host: 'localhost:3300' }
    const folders = (
      await app.inject({ method: 'GET', url: `/api/v1/accounts/${accountId}/folders`, headers })
    ).json().data.folders
    const inbox = folders.find((f: { role: string }) => f.role === 'inbox')
    const list = (
      await app.inject({ method: 'GET', url: `/api/v1/folders/${inbox.id}/messages`, headers })
    ).json().data.items
    const target = list.find((m: { subject: string }) => m.subject === 'Appointment confirmation')
    expect(target.seen).toBe(false)
    expect(target.starred).toBe(false)

    const starred = await app.inject({
      method: 'PATCH',
      url: `/api/v1/messages/${target.id}/flags`,
      headers,
      payload: { starred: true, seen: true },
    })
    expect(starred.statusCode).toBe(200)
    expect(starred.json().data.message).toMatchObject({ starred: true, seen: true })
    expect(gateway.flaggedCalls).toEqual([{ path: 'INBOX', uid: target.uid, flagged: true }])
    expect(gateway.seenCalls).toEqual([{ path: 'INBOX', uid: target.uid, seen: true }])

    const unstarred = await app.inject({
      method: 'PATCH',
      url: `/api/v1/messages/${target.id}/flags`,
      headers,
      payload: { starred: false },
    })
    expect(unstarred.statusCode).toBe(200)
    expect(unstarred.json().data.message.starred).toBe(false)
    expect(gateway.flaggedCalls[1]).toEqual({ path: 'INBOX', uid: target.uid, flagged: false })

    const badFlags = await app.inject({
      method: 'PATCH',
      url: `/api/v1/messages/${target.id}/flags`,
      headers,
      payload: {},
    })
    expect(badFlags.statusCode).toBe(400)

    const archived = await app.inject({
      method: 'POST',
      url: `/api/v1/messages/${target.id}/archive`,
      headers,
      payload: {},
    })
    expect(archived.statusCode).toBe(200)
    expect(gateway.movedCalls[0]).toMatchObject({ path: 'INBOX', uid: target.uid, destinationPath: 'Archive' })
    const gone = await app.inject({ method: 'GET', url: `/api/v1/messages/${target.id}`, headers })
    expect(gone.statusCode).toBe(404)

    const older = list.find((m: { subject: string }) => m.subject === 'Older note')
    const trashed = await app.inject({
      method: 'DELETE',
      url: `/api/v1/messages/${older.id}`,
      headers,
    })
    expect(trashed.statusCode).toBe(200)
    expect(trashed.json().data).toEqual({ deleted: true, trashed: true })
    expect(gateway.movedCalls[1]).toMatchObject({ path: 'INBOX', uid: older.uid, destinationPath: 'Trash' })
  })

  it('bulk updates flags and moves/trashes selected messages', async () => {
    gateway.store.folders.push(
      {
        path: 'Archive',
        name: 'Archive',
        delimiter: '/',
        specialUse: '\\Archive',
        uidValidity: 50,
        uidNext: 1,
        totalCount: 0,
        unreadCount: 0,
      },
      {
        path: 'Trash',
        name: 'Trash',
        delimiter: '/',
        specialUse: '\\Trash',
        uidValidity: 60,
        uidNext: 1,
        totalCount: 0,
        unreadCount: 0,
      },
    )
    const { cookie, accountId } = await setupSynced()
    const headers = { cookie, origin: 'http://localhost:3300', host: 'localhost:3300' }
    const folders = (
      await app.inject({ method: 'GET', url: `/api/v1/accounts/${accountId}/folders`, headers })
    ).json().data.folders
    const inbox = folders.find((f: { role: string }) => f.role === 'inbox')
    const items = (
      await app.inject({ method: 'GET', url: `/api/v1/folders/${inbox.id}/messages`, headers })
    ).json().data.items
    const ids = items.map((m: { id: string }) => m.id)
    expect(ids.length).toBeGreaterThanOrEqual(2)

    const starred = await app.inject({
      method: 'POST',
      url: '/api/v1/messages/bulk',
      headers,
      payload: { ids: [ids[0], ids[1], 'msg_missing'], action: 'star' },
    })
    expect(starred.statusCode).toBe(200)
    expect(starred.json().data).toEqual({ updated: 2, failed: 1 })
    expect(gateway.flaggedCalls).toHaveLength(2)

    const archived = await app.inject({
      method: 'POST',
      url: '/api/v1/messages/bulk',
      headers,
      payload: { ids: [ids[0], ids[1]], action: 'archive' },
    })
    expect(archived.statusCode).toBe(200)
    expect(archived.json().data).toEqual({ updated: 2, failed: 0 })
    expect(gateway.movedCalls.map((call) => call.destinationPath)).toEqual(['Archive', 'Archive'])
    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/messages/bulk',
      headers,
      payload: { ids: [], action: 'star' },
    })
    expect(bad.statusCode).toBe(400)
  })

  it('incrementally fetches only new UIDs and resets on UIDVALIDITY change', async () => {
    const { cookie, accountId } = await setupSynced()
    const folders = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/accounts/${accountId}/folders`,
        headers: { cookie },
      })
    ).json().data.folders
    const inbox = folders[0]

    gateway.envelopeRanges.length = 0
    gateway.store.folders[0] = {
      ...(gateway.store.folders[0] as FakeFolder),
      uidNext: 5,
      totalCount: 4,
      unreadCount: 3,
    }
    gateway.store.envelopes.INBOX?.push(env(4, 'Brand new mail'))
    await engine.syncAccount(accountId)
    expect(gateway.envelopeRanges).toEqual([{ path: 'INBOX', from: 4, to: 4 }])

    let list = await app.inject({
      method: 'GET',
      url: `/api/v1/folders/${inbox.id}/messages`,
      headers: { cookie },
    })
    expect(list.json().data.items[0].subject).toBe('Brand new mail')
    expect(list.json().data.items).toHaveLength(4)

    // UIDVALIDITY change wipes the folder cache and re-seeds newest messages.
    gateway.store.folders[0] = {
      ...(gateway.store.folders[0] as FakeFolder),
      uidValidity: 11,
      uidNext: 2,
      totalCount: 1,
      unreadCount: 1,
    }
    gateway.store.envelopes.INBOX = [env(1, 'After mailbox rebuild')]
    await engine.syncAccount(accountId)
    list = await app.inject({
      method: 'GET',
      url: `/api/v1/folders/${inbox.id}/messages`,
      headers: { cookie },
    })
    expect(list.json().data.items.map((m: { subject: string }) => m.subject)).toEqual([
      'After mailbox rebuild',
    ])
  })

  it('fetches and caches message bodies on first open, sanitizes HTML and serves attachments', async () => {
    const { cookie, accountId } = await setupSynced()
    const folders = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/accounts/${accountId}/folders`,
        headers: { cookie },
      })
    ).json().data.folders
    const messages = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/folders/${folders[0].id}/messages`,
        headers: { cookie },
      })
    ).json().data.items
    const target = messages.find((m: { subject: string }) => m.subject === 'Appointment confirmation')
    expect(target.hasAttachments).toBe(false) // envelope-only before open

    const first = await app.inject({
      method: 'GET',
      url: `/api/v1/messages/${target.id}`,
      headers: { cookie },
    })
    expect(first.statusCode).toBe(200)
    const message = first.json().data.message
    expect(message.bodyText).toContain('appointment is confirmed')
    expect(message.bodyHtml).toContain('<b>confirmed</b>')
    expect(message.snippet).toContain('Your appointment is confirmed')
    expect(message.hasAttachments).toBe(true)
    expect(message.attachments).toHaveLength(1)
    expect(gateway.bodyFetches).toEqual(['INBOX:2'])

    // Second open serves from cache — no extra IMAP round trip.
    const second = await app.inject({
      method: 'GET',
      url: `/api/v1/messages/${target.id}`,
      headers: { cookie },
    })
    expect(second.statusCode).toBe(200)
    expect(gateway.bodyFetches).toEqual(['INBOX:2'])

    const attId = message.attachments[0].id as string
    const download = await app.inject({
      method: 'GET',
      url: `/api/v1/attachments/${attId}`,
      headers: { cookie },
    })
    expect(download.statusCode).toBe(200)
    expect(download.headers['content-type']).toContain('application/pdf')
    expect(String(download.headers['content-disposition'])).toContain('attachment;')
    expect(String(download.headers['content-disposition'])).toContain('visit-summary.pdf')
    expect(download.headers['x-content-type-options']).toBe('nosniff')
    expect(download.body).toBe('%PDF-1.4 test')
  })

  it('marks messages read/unread through the gateway and records sync errors', async () => {
    const { cookie, accountId } = await setupSynced()
    const folders = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/accounts/${accountId}/folders`,
        headers: { cookie },
      })
    ).json().data.folders
    const messages = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/folders/${folders[0].id}/messages`,
        headers: { cookie },
      })
    ).json().data.items
    const unread = messages.find((m: { seen: boolean }) => !m.seen)

    const mark = await app.inject({
      method: 'POST',
      url: `/api/v1/messages/${unread.id}/read`,
      headers: { cookie, origin: 'http://localhost:3300', host: 'localhost:3300' },
      payload: { read: true },
    })
    expect(mark.statusCode).toBe(200)
    expect(mark.json().data.message.seen).toBe(true)
    expect(gateway.seenCalls).toEqual([{ path: 'INBOX', uid: 2, seen: true }])

    // Same state again is a no-op (no extra IMAP flag call).
    await app.inject({
      method: 'POST',
      url: `/api/v1/messages/${unread.id}/read`,
      headers: { cookie, origin: 'http://localhost:3300', host: 'localhost:3300' },
      payload: { read: true },
    })
    expect(gateway.seenCalls).toHaveLength(1)

    const unmark = await app.inject({
      method: 'POST',
      url: `/api/v1/messages/${unread.id}/read`,
      headers: { cookie, origin: 'http://localhost:3300', host: 'localhost:3300' },
      payload: { read: false },
    })
    expect(unmark.json().data.message.seen).toBe(false)
    expect(gateway.seenCalls[1]).toEqual({ path: 'INBOX', uid: 2, seen: false })

    // A failing folder list records last_sync_error on the account.
    gateway.listFolders = async () => {
      throw new Error('IMAP throttled')
    }
    nowMs += 60_000
    await engine.syncAccount(accountId)
    const accounts = await app.inject({ method: 'GET', url: '/api/v1/accounts', headers: { cookie } })
    expect(accounts.json().data.accounts[0].lastSyncError).toBe('IMAP throttled')
    expect(accounts.json().data.accounts[0].lastSyncAt).toBe(new Date(nowMs).toISOString())
  })

  it('keeps going when one folder fails and reports the folder error', async () => {
    const original = gateway.fetchEnvelopes.bind(gateway)
    gateway.fetchEnvelopes = async (account, path, from, to) => {
      if (path === 'INBOX') throw new Error('Unexpected close')
      return original(account, path, from, to)
    }
    const { cookie } = await signup()
    const res = await connect(cookie)
    const accountId = res.json().data.account.id as string
    await engine.syncAccount(accountId)

    const accounts = await app.inject({ method: 'GET', url: '/api/v1/accounts', headers: { cookie } })
    expect(accounts.json().data.accounts[0].lastSyncError).toContain('INBOX')
    const folders = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/accounts/${accountId}/folders`,
        headers: { cookie },
      })
    ).json().data.folders
    const inbox = folders.find((f: { path: string }) => f.path === 'INBOX')
    const notification = folders.find((f: { path: string }) => f.path === 'Notification')
    expect(inbox.lastSyncedAt).toBeNull()
    expect(notification.lastSyncedAt).not.toBeNull()
    const notifList = await app.inject({
      method: 'GET',
      url: `/api/v1/folders/${notification.id}/messages`,
      headers: { cookie },
    })
    expect(notifList.json().data.items.map((m: { subject: string }) => m.subject)).toContain(
      'Security alert',
    )

    // Once the connection recovers, INBOX catches up on the next sweep.
    gateway.fetchEnvelopes = original
    await engine.syncAccount(accountId)
    const after = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/accounts/${accountId}/folders`,
        headers: { cookie },
      })
    ).json().data.folders
    const inboxAfter = after.find((f: { path: string }) => f.path === 'INBOX')
    expect(inboxAfter.lastSyncedAt).not.toBeNull()
  })

  it('isolates accounts, folders, messages and attachments per user', async () => {
    const { cookie, accountId } = await setupSynced()
    const folders = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/accounts/${accountId}/folders`,
        headers: { cookie },
      })
    ).json().data.folders
    const messages = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/folders/${folders[0].id}/messages`,
        headers: { cookie },
      })
    ).json().data.items
    const target = messages.find((m: { subject: string }) => m.subject === 'Appointment confirmation')
    const detail = await app.inject({
      method: 'GET',
      url: `/api/v1/messages/${target.id}`,
      headers: { cookie },
    })
    const attId = detail.json().data.message.attachments[0].id as string

    const other = await signup('other@example.com')
    const checks: Array<[string, string?]> = [
      ['GET', `/api/v1/accounts/${accountId}/folders`],
      ['POST', `/api/v1/accounts/${accountId}/sync`],
      ['GET', `/api/v1/folders/${folders[0].id}/messages`],
      ['GET', `/api/v1/messages/${target.id}`],
      ['GET', `/api/v1/attachments/${attId}`],
    ]
    for (const [method, url] of checks) {
      const res = await app.inject({
        method: method as 'GET' | 'POST',
        url: url as string,
        headers: {
          cookie: other.cookie,
          origin: 'http://localhost:3300',
          host: 'localhost:3300',
        },
      })
      expect(res.statusCode).toBe(404)
    }
    const otherAccounts = await app.inject({
      method: 'GET',
      url: '/api/v1/accounts',
      headers: { cookie: other.cookie },
    })
    expect(otherAccounts.json().data.accounts).toHaveLength(0)
  })

  it('requires authentication for every mail route', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/accounts' })
    expect(res.statusCode).toBe(401)
    const sync = await app.inject({ method: 'POST', url: '/api/v1/accounts/acc_1/sync' })
    expect(sync.statusCode).toBe(401)
  })

  it('returns 404 when the message body vanished from the server', async () => {
    const { cookie, accountId } = await setupSynced()
    const folders = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/accounts/${accountId}/folders`,
        headers: { cookie },
      })
    ).json().data.folders
    const messages = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/folders/${folders[0].id}/messages`,
        headers: { cookie },
      })
    ).json().data.items
    const target = messages.find((m: { subject: string }) => m.subject === 'Older note')
    gateway.store.bodies['INBOX:1'] = null
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/messages/${target.id}`,
      headers: { cookie },
    })
    expect(res.statusCode).toBe(404)
  })
})

describe('send + threads (M2)', () => {
  async function setup() {
    const { cookie } = await signup()
    const res = await connect(cookie)
    const accountId = res.json().data.account.id as string
    await engine.syncAccount(accountId)
    return { cookie, accountId }
  }

  it('sends through SMTP, appends the raw copy to Sent with \\Seen, and keeps thread headers', async () => {
    const { cookie, accountId } = await setup()
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/messages/send',
      headers: { cookie, origin: 'http://localhost:3300', host: 'localhost:3300' },
      payload: {
        accountId,
        to: 'Other Person <other@example.com>, second@example.com',
        cc: 'cc@example.com',
        subject: 'Re: Appointment confirmation',
        text: 'Sounds good, see you Friday.',
        inReplyTo: '<msg2@example.com>',
        references: ['<root@example.com>'],
      },
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().data).toEqual({ sent: true, savedToSent: true })
    expect(sentCalls).toHaveLength(1)
    expect(sentCalls[0]?.envelope.from).toBe('xeroneon@xeroneon.dev')
    expect(sentCalls[0]?.envelope.to).toEqual([
      'other@example.com',
      'second@example.com',
      'cc@example.com',
    ])
    const raw = gateway.appended[0]
    expect(raw?.path).toBe('Sent')
    expect(raw?.flags).toEqual(['\\Seen'])
    const text = raw?.raw.toString('utf8') ?? ''
    expect(text).toContain('In-Reply-To: <msg2@example.com>')
    expect(text).toMatch(/References:.*<root@example\.com>.*<msg2@example\.com>/is)
    expect(text).toContain('Subject: Re: Appointment confirmation')
    expect(text).toContain('Sounds good, see you Friday.')
    expect(text).toMatch(/Message-ID: <mailx\./i)
  })

  it('detects Zoho SMTP auto-save in Sent instead of appending a duplicate', async () => {
    const { cookie, accountId } = await setup()
    autoSaveToSent = true
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/messages/send',
      headers: { cookie, origin: 'http://localhost:3300', host: 'localhost:3300' },
      payload: { accountId, to: 'other@example.com', subject: 'Auto-saved sent', text: 'hello' },
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().data).toEqual({ sent: true, savedToSent: true })
    expect(gateway.appended).toHaveLength(0)
  })

  it('saves a new draft to Drafts, replaces an existing draft by Message-ID, and deletes it', async () => {
    const { cookie, accountId } = await setup()
    const headers = { cookie, origin: 'http://localhost:3300', host: 'localhost:3300' }
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/drafts',
      headers,
      payload: {
        accountId,
        to: 'draft@example.com',
        subject: 'Unfinished thought',
        text: 'Draft body v1.',
      },
    })
    expect(created.statusCode).toBe(200)
    const draftId = created.json().data.messageId as string
    expect(draftId).toMatch(/^<mailx\./)
    expect(created.json().data.replaced).toBe(false)
    const appended = gateway.appended[0]
    expect(appended?.path).toBe('Drafts')
    expect(appended?.flags).toEqual(['\\Draft', '\\Seen'])
    expect(appended?.raw.toString('utf8')).toContain('Draft body v1.')
    expect(appended?.raw.toString('utf8')).toMatch(new RegExp(`Message-ID: ${draftId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`))

    // Simulate the existing draft as visible over IMAP, then update it.
    gateway.store.folders.push({
      path: 'Drafts',
      name: 'Drafts',
      delimiter: '/',
      specialUse: '\\Drafts',
      uidValidity: 40,
      uidNext: 2,
      totalCount: 1,
      unreadCount: 0,
    })
    gateway.store.envelopes.Drafts = [env(1, 'Unfinished thought', { messageId: draftId })]
    const updated = await app.inject({
      method: 'POST',
      url: '/api/v1/drafts',
      headers,
      payload: {
        accountId,
        messageId: draftId,
        to: 'draft@example.com',
        subject: 'Unfinished thought',
        text: 'Draft body v2.',
      },
    })
    expect(updated.statusCode).toBe(200)
    expect(updated.json().data.messageId).toBe(draftId)
    expect(updated.json().data.replaced).toBe(true)
    expect(gateway.deleted).toEqual([{ path: 'Drafts', uids: [1] }])
    expect(gateway.appended[1]?.raw.toString('utf8')).toContain('Draft body v2.')

    const removed = await app.inject({
      method: 'DELETE',
      url: `/api/v1/drafts?accountId=${accountId}&messageId=${encodeURIComponent(draftId)}`,
      headers,
    })
    expect(removed.statusCode).toBe(200)
    expect(removed.json().data.deleted).toBe(true)
    expect(removed.json().data.removed).toBeGreaterThanOrEqual(1)
  })

  it('validates recipients, hides foreign accounts, and reports SMTP failures', async () => {
    const { cookie, accountId } = await setup()
    const headers = { cookie, origin: 'http://localhost:3300', host: 'localhost:3300' }
    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/messages/send',
      headers,
      payload: { accountId, to: 'not-an-email', subject: 'x', text: 'y' },
    })
    expect(bad.statusCode).toBe(400)
    const foreign = await app.inject({
      method: 'POST',
      url: '/api/v1/messages/send',
      headers,
      payload: { accountId: 'acc_missing', to: 'a@example.com', subject: 'x', text: 'y' },
    })
    expect(foreign.statusCode).toBe(404)
    failSend = true
    const failed = await app.inject({
      method: 'POST',
      url: '/api/v1/messages/send',
      headers,
      payload: { accountId, to: 'a@example.com', subject: 'x', text: 'y' },
    })
    expect(failed.statusCode).toBe(502)
    expect(gateway.appended).toHaveLength(0)
  })

  it('returns the conversation for a thread, including replies with References', async () => {
    const { cookie, accountId } = await setup()
    const inboxFolder = gateway.store.folders.find((f) => f.path === 'INBOX')
    if (inboxFolder) {
      inboxFolder.uidNext = 5
      inboxFolder.totalCount = 4
    }
    gateway.store.envelopes.INBOX?.push(
      env(4, 'Re: Appointment confirmation', {
        messageId: '<reply4@example.com>',
        inReplyTo: '<msg2@example.com>',
        references: ['<msg2@example.com>'],
        flags: ['\\Seen'],
      }),
    )
    await engine.syncAccount(accountId)
    const folders = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/accounts/${accountId}/folders`,
        headers: { cookie },
      })
    ).json().data.folders
    const inboxId = folders.find((f: { role: string }) => f.role === 'inbox').id
    const list = (
      await app.inject({
        method: 'GET',
        url: `/api/v1/folders/${inboxId}/messages`,
        headers: { cookie },
      })
    ).json().data.items
    const root = list.find((m: { subject: string }) => m.subject === 'Appointment confirmation')
    const reply = list.find((m: { subject: string }) => m.subject === 'Re: Appointment confirmation')
    expect(root).toBeTruthy()
    expect(reply).toBeTruthy()
    const res = await app.inject({
      method: 'GET',
      url: `/api/v1/messages/${reply.id}/thread`,
      headers: { cookie },
    })
    expect(res.statusCode).toBe(200)
    const items = res.json().data.items
    expect(items.map((m: { subject: string }) => m.subject)).toEqual([
      'Appointment confirmation',
      'Re: Appointment confirmation',
    ])
    const rootThread = await app.inject({
      method: 'GET',
      url: `/api/v1/messages/${root.id}/thread`,
      headers: { cookie },
    })
    expect(rootThread.json().data.items).toHaveLength(2)
  })
})
