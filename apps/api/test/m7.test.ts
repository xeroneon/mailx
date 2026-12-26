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

let db: Db
let app: FastifyInstance
let gateway: FakeGateway
let engine: SyncEngine
let dataDir: string
const ctx = { origin: 'https://mail.xeroneon.dev' }
let sentCalls: Array<{ raw: Buffer; envelope: { from: string; to: string[] } }> = []

class FakeGateway implements MailGateway {
  folders: RemoteFolder[] = []
  envelopes: Record<string, RemoteEnvelope[]> = {}
  appended: Array<{ path: string; raw: Buffer; flags: string[] }> = []
  async verifyLogin(_a: AccountCredentials): Promise<void> {}
  async listFolders(_a: AccountCredentials): Promise<RemoteFolder[]> {
    return this.folders.map((folder) => ({ ...folder }))
  }
  async fetchEnvelopes(_a: AccountCredentials, path: string, fromUid: number, toUid: number) {
    return (this.envelopes[path] ?? []).filter((e) => e.uid >= fromUid && e.uid <= toUid)
  }
  async fetchBody(): Promise<RemoteBody | null> {
    return null
  }
  async setSeen(): Promise<void> {}
  async appendMessage(_a: AccountCredentials, path: string, raw: Buffer, flags: string[] = []) {
    this.appended.push({ path, raw, flags })
    return { uid: 900 }
  }
  async deleteMessages(): Promise<void> {}
  async setFlagged(): Promise<void> {}
  async moveMessage(): Promise<void> {}
}

function env(uid: number, subject: string): RemoteEnvelope {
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
  }
}

beforeEach(() => {
  db = openDatabase(':memory:')
  bootstrap(db)
  dataDir = mkdtempSync(join(tmpdir(), 'mailx-m7-test-'))
  gateway = new FakeGateway()
  gateway.folders = [
    {
      path: 'INBOX',
      name: 'INBOX',
      delimiter: '/',
      specialUse: null,
      uidValidity: 10,
      uidNext: 6,
      totalCount: 3,
      unreadCount: 0,
    },
    {
      path: 'Sent',
      name: 'Sent',
      delimiter: '/',
      specialUse: '\\Sent',
      uidValidity: 30,
      uidNext: 1,
      totalCount: 0,
      unreadCount: 0,
    },
    {
      path: 'Drafts',
      name: 'Drafts',
      delimiter: '/',
      specialUse: '\\Drafts',
      uidValidity: 40,
      uidNext: 1,
      totalCount: 0,
      unreadCount: 0,
    },
  ]
  gateway.envelopes = {
    INBOX: [env(1, 'Alpha welcome'), env(2, 'Beta invoice'), env(3, 'Gamma note')],
  }
  sentCalls = []
  engine = new SyncEngine({ db, gateway, now: () => Date.UTC(2026, 11, 27, 18, 0, 0), initialLimit: 50 })
  app = buildApp({
    config: loadConfig({
      MAILX_PUBLIC_URL: ctx.origin,
      MAILX_ALLOW_SIGNUP: 'true',
      MAILX_LOG_LEVEL: 'silent',
      MAILX_DATA_DIR: dataDir,
    }),
    db,
    now: () => Date.UTC(2026, 11, 27, 18, 0, 0),
    logger: false,
    gateway,
    engine,
    sendRaw: async (_account, raw, envelope) => {
      sentCalls.push({ raw, envelope })
    },
  })
})

afterEach(async () => {
  await app?.close()
  rmSync(dataDir, { recursive: true, force: true })
})

async function setup() {
  const signup = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/signup',
    headers: { origin: ctx.origin },
    payload: { email: 'owner@example.com', password: 'long-enough-password', client: 'browser' },
  })
  expect(signup.statusCode).toBe(201)
  const raw = String(signup.headers['set-cookie'])
  const cookie = raw.split(';')[0] ?? ''
  const connect = await app.inject({
    method: 'POST',
    url: '/api/v1/accounts',
    headers: { cookie, origin: ctx.origin },
    payload: { email: 'xeroneon@xeroneon.dev', password: 'zoho-app-password' },
  })
  expect(connect.statusCode).toBe(201)
  const accountId = connect.json().data.account.id as string
  await engine.syncAccount(accountId)
  return { cookie, accountId }
}

async function upload(
  cookie: string,
  filename: string,
  content: Buffer,
  type = 'text/plain',
) {
  const res = await app.inject({
    method: 'POST',
    url: `/api/v1/uploads?filename=${encodeURIComponent(filename)}&type=${encodeURIComponent(type)}`,
    headers: { cookie, origin: ctx.origin, 'content-type': 'application/octet-stream' },
    payload: content,
  })
  return res
}

describe('M7 outgoing attachments', () => {
  it('stages a binary upload, sends it as MIME attachment, and discards it after send', async () => {
    const { cookie, accountId } = await setup()
    const unauth = await app.inject({
      method: 'POST',
      url: '/api/v1/uploads?filename=x.txt',
      headers: { 'content-type': 'application/octet-stream' },
      payload: Buffer.from('nope'),
    })
    expect(unauth.statusCode).toBe(401)

    const content = Buffer.from('hello attachment bytes')
    const res = await upload(cookie, 'hello.txt', content)
    expect(res.statusCode).toBe(201)
    const uploadData = res.json().data.upload as { id: string; filename: string; sizeBytes: number }
    expect(uploadData.filename).toBe('hello.txt')
    expect(uploadData.sizeBytes).toBe(content.length)

    const send = await app.inject({
      method: 'POST',
      url: '/api/v1/messages/send',
      headers: { cookie, origin: ctx.origin },
      payload: {
        accountId,
        to: 'owner@example.com',
        subject: 'With attachment',
        text: 'See attached',
        attachments: [{ uploadId: uploadData.id }],
      },
    })
    expect(send.statusCode).toBe(200)
    expect(send.json().data.sent).toBe(true)
    const raw = sentCalls.at(-1)?.raw.toString('utf8') ?? ''
    expect(raw).toContain('filename')
    expect(raw).toContain('hello.txt')
    expect(raw).toContain('text/plain')
    // Nodemailer emits the attachment content as base64 in the MIME part.
    expect(raw).toContain(content.toString('base64'))

    // Upload was consumed; reusing the same id is rejected cleanly.
    const again = await app.inject({
      method: 'POST',
      url: '/api/v1/messages/send',
      headers: { cookie, origin: ctx.origin },
      payload: {
        accountId,
        to: 'owner@example.com',
        subject: 'Again',
        text: 'See attached',
        attachments: [{ uploadId: uploadData.id }],
      },
    })
    expect(again.statusCode).toBe(400)
    expect(again.json().error.message).toContain('missing or expired')
  })

  it('includes an uploaded attachment in a Zoho draft (IMAP APPEND) and rejects foreign uploads', async () => {
    const { cookie, accountId } = await setup()
    const res = await upload(cookie, 'draft-note.txt', Buffer.from('draft body file'))
    expect(res.statusCode).toBe(201)
    const uploadId = res.json().data.upload.id as string
    const draft = await app.inject({
      method: 'POST',
      url: '/api/v1/drafts',
      headers: { cookie, origin: ctx.origin },
      payload: {
        accountId,
        to: 'owner@example.com',
        subject: 'Draft with file',
        text: 'Draft text',
        attachments: [{ uploadId }],
      },
    })
    expect(draft.statusCode).toBe(200)
    const appended = gateway.appended.at(-1)
    expect(appended?.path).toBe('Drafts')
    const raw = appended?.raw.toString('utf8') ?? ''
    expect(raw).toContain('draft-note.txt')
    expect(raw).toContain(Buffer.from('draft body file').toString('base64'))

    // Uploading then using another user's id is impossible (404/validation).
    const second = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/signup',
      headers: { origin: ctx.origin },
      payload: { email: 'other@example.com', password: 'long-enough-password' },
    })
    const otherCookie = String(second.headers['set-cookie']).split(';')[0] ?? ''
    const otherAccount = await app.inject({
      method: 'POST',
      url: '/api/v1/accounts',
      headers: { cookie: otherCookie, origin: ctx.origin },
      payload: { email: 'other@xeroneon.dev', password: 'zoho-app-password' },
    })
    const foreign = await app.inject({
      method: 'POST',
      url: '/api/v1/drafts',
      headers: { cookie: otherCookie, origin: ctx.origin },
      payload: {
        accountId: otherAccount.json().data.account.id,
        to: 'owner@example.com',
        text: 'steal',
        attachments: [{ uploadId }],
      },
    })
    expect(foreign.statusCode).toBe(400)
  })
})

describe('M7 pagination', () => {
  it('pages folders with a stable cursor and real totals', async () => {
    const { cookie, accountId } = await setup()
    const folders = await app.inject({
      method: 'GET',
      url: `/api/v1/accounts/${accountId}/folders`,
      headers: { cookie },
    })
    const inbox = folders.json().data.folders.find((f: { role: string }) => f.role === 'inbox')
    expect(inbox.totalCount).toBe(3)

    const first = await app.inject({
      method: 'GET',
      url: `/api/v1/folders/${inbox.id}/messages?limit=2`,
      headers: { cookie },
    })
    expect(first.statusCode).toBe(200)
    const page1 = first.json().data as {
      items: Array<{ id: string; subject: string }>
      total: number
      nextCursor: string | null
    }
    expect(page1.items.map((i) => i.subject)).toEqual(['Gamma note', 'Beta invoice'])
    expect(page1.total).toBe(3)
    expect(page1.nextCursor).toMatch(/^\d+:\d+$/)

    const second = await app.inject({
      method: 'GET',
      url: `/api/v1/folders/${inbox.id}/messages?limit=2&cursor=${encodeURIComponent(page1.nextCursor!)}`,
      headers: { cookie },
    })
    const page2 = second.json().data as {
      items: Array<{ subject: string }>
      nextCursor: string | null
    }
    expect(page2.items.map((i) => i.subject)).toEqual(['Alpha welcome'])
    expect(page2.nextCursor).toBeNull()
  })

  it('pages search results with cursors and reports total matches', async () => {
    const { cookie } = await setup()
    const first = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=Welcome&limit=1',
      headers: { cookie },
    })
    expect(first.statusCode).toBe(200)
    const d1 = first.json().data as {
      items: Array<{ subject: string }>
      total: number
      nextCursor: string | null
    }
    expect(d1.total).toBe(1)
    expect(d1.items).toHaveLength(1)

    const broad = await app.inject({
      method: 'GET',
      url: '/api/v1/search?q=in:inbox&limit=1',
      headers: { cookie },
    })
    const broad1 = broad.json().data as {
      items: Array<{ subject: string }>
      total: number
      nextCursor: string | null
    }
    expect(broad1.total).toBe(3)
    expect(broad1.items).toHaveLength(1)
    expect(broad1.nextCursor).toMatch(/^\d+:\d+$/)
    const next = await app.inject({
      method: 'GET',
      url: `/api/v1/search?q=in:inbox&limit=1&cursor=${encodeURIComponent(broad1.nextCursor!)}`,
      headers: { cookie },
    })
    const broad2 = next.json().data as { items: Array<{ subject: string }>; total: number }
    expect(broad2.total).toBe(3)
    expect(broad2.items).toHaveLength(1)
    expect(broad2.items[0]!.subject).not.toBe(broad1.items[0]!.subject)
  })
})
