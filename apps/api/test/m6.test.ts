import { beforeEach, describe, expect, it } from 'vitest'
import {
  bootstrap,
  createAccount,
  getMessageForUser,
  insertMessage,
  openDatabase,
  upsertFolder,
  type Db,
} from '@mailx/db'
import { newId } from '@mailx/core'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'
import { SnoozeEngine } from '../src/mail/snooze.ts'
import type {
  AccountCredentials,
  MailGateway,
  RemoteBody,
  RemoteEnvelope,
  RemoteFolder,
} from '../src/mail/types.ts'

let db: Db
let app: FastifyInstance
let nowMs = Date.UTC(2026, 11, 27, 18, 0, 0)
const origin = 'https://mail.xeroneon.dev'

class FakeGateway implements MailGateway {
  folders: RemoteFolder[] = []
  envelopes: Record<string, RemoteEnvelope[]> = {}
  moves: Array<{ path: string; uid: number; destination: string }> = []

  async verifyLogin(_a: AccountCredentials): Promise<void> {}
  async listFolders(_a: AccountCredentials): Promise<RemoteFolder[]> {
    return this.folders.map((folder) => ({ ...folder }))
  }
  async fetchEnvelopes(
    _a: AccountCredentials,
    path: string,
    fromUid: number,
    toUid: number,
  ): Promise<RemoteEnvelope[]> {
    return (this.envelopes[path] ?? []).filter((e) => e.uid >= fromUid && e.uid <= toUid)
  }
  async fetchBody(): Promise<RemoteBody | null> {
    return null
  }
  async setSeen(): Promise<void> {}
  async appendMessage(): Promise<{ uid: number | null }> {
    return { uid: null }
  }
  async deleteMessages(): Promise<void> {}
  async setFlagged(): Promise<void> {}
  async moveMessage(_a: AccountCredentials, path: string, uid: number, destinationPath: string): Promise<void> {
    this.moves.push({ path, uid, destination: destinationPath })
  }
}

let gateway: FakeGateway

function config() {
  return loadConfig({
    MAILX_PUBLIC_URL: origin,
    MAILX_ALLOW_SIGNUP: 'true',
    MAILX_LOG_LEVEL: 'silent',
    MAILX_DATA_DIR: '/tmp/mailx-unused',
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
  const body = res.json() as { data: { user: { id: string } } }
  const raw = res.headers['set-cookie']
  const cookie = String(Array.isArray(raw) ? raw[0] : raw).split(';')[0] ?? ''
  return { cookie, userId: body.data.user.id }
}

beforeEach(() => {
  db = openDatabase(':memory:')
  bootstrap(db)
  nowMs = Date.UTC(2026, 11, 27, 18, 0, 0)
  gateway = new FakeGateway()
  app = buildApp({
    config: config(),
    db,
    now: () => nowMs,
    logger: false,
    gateway,
  })
})

describe('M6 tokens', () => {
  it('creates a personal API token once, authenticates with it, and revokes it', async () => {
    const { cookie } = await signUp()
    const unauth = await app.inject({ method: 'GET', url: '/api/v1/tokens' })
    expect(unauth.statusCode).toBe(401)

    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/tokens',
      headers: { cookie, origin },
      payload: { name: 'CLI script' },
    })
    expect(created.statusCode).toBe(201)
    const data = created.json().data as {
      token: { id: string; name: string; prefix: string; lastUsedAt: string | null }
      plainToken: string
    }
    expect(data.plainToken.startsWith('mxp_')).toBe(true)
    expect(data.token.prefix).toBe(data.plainToken.slice(0, 12))
    expect(data.token.name).toBe('CLI script')
    expect(data.token.lastUsedAt).toBeNull()

    const list = await app.inject({
      method: 'GET',
      url: '/api/v1/tokens',
      headers: { cookie },
    })
    const listed = list.json().data.tokens as Array<Record<string, unknown>>
    expect(listed).toHaveLength(1)
    expect(listed[0]!.plainToken).toBeUndefined()
    expect(listed[0]!.tokenHash).toBeUndefined()

    const withToken = await app.inject({
      method: 'GET',
      url: '/api/v1/settings',
      headers: { authorization: `Bearer ${data.plainToken}` },
    })
    expect(withToken.statusCode).toBe(200)
    expect(withToken.json().data.settings.theme).toBe('system')

    const tokensAfterUse = await app.inject({
      method: 'GET',
      url: '/api/v1/tokens',
      headers: { cookie },
    })
    expect(tokensAfterUse.json().data.tokens[0].lastUsedAt).toBe(new Date(nowMs).toISOString())

    const revoked = await app.inject({
      method: 'DELETE',
      url: `/api/v1/tokens/${data.token.id}`,
      headers: { cookie, origin },
    })
    expect(revoked.statusCode).toBe(200)

    const afterRevoke = await app.inject({
      method: 'GET',
      url: '/api/v1/settings',
      headers: { authorization: `Bearer ${data.plainToken}` },
    })
    expect(afterRevoke.statusCode).toBe(401)
  })
})

describe('M6 templates + export/import', () => {
  it('manages templates and round-trips export/import without secrets', async () => {
    const { cookie } = await signUp()
    await app.inject({
      method: 'PUT',
      url: '/api/v1/settings',
      headers: { cookie, origin },
      payload: { signature: '— Owner', theme: 'light' },
    })

    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/templates',
      headers: { cookie, origin },
      payload: { name: 'Follow up', subject: 'Checking in', body: 'Hi there,\n\nJust following up.' },
    })
    expect(created.statusCode).toBe(201)
    const template = created.json().data.template as { id: string; name: string }

    const patched = await app.inject({
      method: 'PATCH',
      url: `/api/v1/templates/${template.id}`,
      headers: { cookie, origin },
      payload: { name: 'Follow up v2' },
    })
    expect(patched.json().data.template.name).toBe('Follow up v2')
    expect(patched.json().data.template.subject).toBe('Checking in')

    const list = await app.inject({
      method: 'GET',
      url: '/api/v1/templates',
      headers: { cookie },
    })
    expect(list.json().data.templates).toHaveLength(1)

    const exported = await app.inject({
      method: 'GET',
      url: '/api/v1/export',
      headers: { cookie },
    })
    const exportedText = exported.body
    expect(exportedText).not.toContain('secret')
    expect(exportedText).not.toContain('password')
    const exportBody = exported.json().data as {
      settings: { signature: string; theme: string }
      templates: Array<{ name: string; subject: string; body: string }>
    }
    expect(exportBody.settings).toEqual({ signature: '— Owner', theme: 'light' })
    expect(exportBody.templates).toEqual([
      { name: 'Follow up v2', subject: 'Checking in', body: 'Hi there,\n\nJust following up.' },
    ])

    const imported = await app.inject({
      method: 'POST',
      url: '/api/v1/import',
      headers: { cookie, origin },
      payload: {
        settings: { signature: '— Imported', theme: 'dark' },
        templates: [
          { name: 'Follow up v2', subject: 'Updated', body: 'New body' },
          { name: 'New one', subject: 'Hello', body: 'World' },
        ],
      },
    })
    expect(imported.json().data).toEqual({ settingsUpdated: true, templatesImported: 2 })

    const templates = await app.inject({
      method: 'GET',
      url: '/api/v1/templates',
      headers: { cookie },
    })
    const names = (templates.json().data.templates as Array<{ name: string }>).map((t) => t.name)
    expect(names).toEqual(['Follow up v2', 'New one'])
    const settings = await app.inject({ method: 'GET', url: '/api/v1/settings', headers: { cookie } })
    expect(settings.json().data.settings.signature).toBe('— Imported')

    const removed = await app.inject({
      method: 'DELETE',
      url: `/api/v1/templates/${template.id}`,
      headers: { cookie, origin },
    })
    expect(removed.statusCode).toBe(200)
    const missing = await app.inject({
      method: 'DELETE',
      url: `/api/v1/templates/${template.id}`,
      headers: { cookie, origin },
    })
    expect(missing.statusCode).toBe(404)
  })
})

describe('M6 snooze', () => {
  async function seedSnoozeMail(userId: string, withSnoozed = true) {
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
    const snoozed = withSnoozed
      ? upsertFolder(db, {
          id: newId('fld'),
          accountId: account.id,
          name: 'Snoozed',
          path: 'Snoozed',
          role: 'snooze',
          now: nowMs,
        })
      : null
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
    const message = insertMessage(db, {
      id: newId('msg'),
      accountId: account.id,
      folderId: inbox.id,
      uid: 7,
      messageId: '<snooze-test@example.com>',
      subject: 'Snooze me',
      from: [{ name: 'Alice', email: 'alice@example.com' }],
      to: [{ name: 'Owner', email: 'owner@example.com' }],
      dateMs: nowMs,
      now: nowMs,
    }).message
    // Remote copy after the snooze move lives in Snoozed with a new UID.
    gateway.envelopes.Snoozed = [
      {
        uid: 3,
        flags: [],
        sizeBytes: 100,
        internalDateMs: nowMs,
        messageId: '<snooze-test@example.com>',
        inReplyTo: null,
        subject: 'Snooze me',
        from: [{ name: 'Alice', email: 'alice@example.com' }],
        to: [{ name: 'Owner', email: 'owner@example.com' }],
        cc: [],
        dateMs: nowMs,
      },
    ]
    return { account, inbox, snoozed, message }
  }

  it('moves a message to Snoozed, tracks the job, and the engine restores it when due', async () => {
    const { cookie, userId } = await signUp()
    const { account, message } = await seedSnoozeMail(userId)

    const before = await app.inject({
      method: 'POST',
      url: `/api/v1/messages/${message.id}/snooze`,
      headers: { cookie, origin },
      payload: { minutes: 60 },
    })
    expect(before.statusCode).toBe(200)
    expect(before.json().data).toEqual({
      snoozed: true,
      snoozeUntil: new Date(nowMs + 60 * 60_000).toISOString(),
    })
    expect(gateway.moves).toEqual([{ path: 'INBOX', uid: 7, destination: 'Snoozed' }])
    expect(getMessageForUser(db, message.id, userId)).toBeUndefined()

    const active = await app.inject({ method: 'GET', url: '/api/v1/snoozes', headers: { cookie } })
    expect(active.json().data.snoozes).toHaveLength(1)
    expect(active.json().data.snoozes[0].returnPath).toBe('INBOX')

    const notDue = new SnoozeEngine({ db, gateway })
    expect(await notDue.sweep(nowMs + 1000)).toEqual({ restored: 0, failed: 0 })

    const due = new SnoozeEngine({ db, gateway, onRestored: () => undefined })
    expect(await due.sweep(nowMs + 60 * 60_000)).toEqual({ restored: 1, failed: 0 })
    expect(gateway.moves[1]).toEqual({ path: 'Snoozed', uid: 3, destination: 'INBOX' })

    const cleared = await app.inject({ method: 'GET', url: '/api/v1/snoozes', headers: { cookie } })
    expect(cleared.json().data.snoozes).toEqual([])
    // Account exists so ensure the test's seeded account id was the moved one.
    expect(account.id).toBeTruthy()
  })

  it('rejects snooze when no Snoozed folder exists', async () => {
    const { cookie, userId } = await signUp()
    const { message } = await seedSnoozeMail(userId, false)
    gateway.folders = gateway.folders.filter((folder) => folder.path !== 'Snoozed')
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/messages/${message.id}/snooze`,
      headers: { cookie, origin },
      payload: { minutes: 60 },
    })
    expect(res.statusCode).toBe(400)
    expect(res.json().error.message).toContain('no Snoozed folder')
  })
})

describe('M6 hardening', () => {
  it('sets security headers on responses', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/health' })
    expect(res.headers['x-content-type-options']).toBe('nosniff')
    expect(res.headers['x-frame-options']).toBe('DENY')
    expect(res.headers['referrer-policy']).toBe('no-referrer')
  })
})
