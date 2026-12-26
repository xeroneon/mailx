import { beforeEach, describe, expect, it } from 'vitest'
import {
  bootstrap,
  createAccount,
  insertMessage,
  openDatabase,
  upsertFolder,
  type Db,
} from '@mailx/db'
import { newId } from '@mailx/core'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'
import type { MailGateway } from '../src/mail/types.ts'

let db: Db
let app: FastifyInstance
const nowMs = Date.UTC(2026, 11, 27, 18, 0, 0)

async function signUp(): Promise<{ cookie: string; userId: string }> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/signup',
    headers: { origin: 'https://mail.xeroneon.dev' },
    payload: { email: 'owner@example.com', password: 'long-enough-password', client: 'browser' },
  })
  expect(res.statusCode).toBe(201)
  const body = res.json() as { data: { user: { id: string } } }
  const cookie = res.headers['set-cookie']
  const raw = Array.isArray(cookie) ? cookie[0] : cookie
  return { cookie: String(raw).split(';')[0] ?? '', userId: body.data.user.id }
}

function seedMail(userId: string) {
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
  const trash = upsertFolder(db, {
    id: newId('fld'),
    accountId: account.id,
    name: 'Trash',
    path: 'Trash',
    role: 'trash',
    now: nowMs,
  })
  const add = (
    folderId: string,
    uid: number,
    from: Array<{ name: string; email: string }>,
    to: Array<{ name: string; email: string }>,
    cc: Array<{ name: string; email: string }> = [],
  ) =>
    insertMessage(db, {
      id: newId('msg'),
      accountId: account.id,
      folderId,
      uid,
      subject: `Message ${uid}`,
      from,
      to,
      cc,
      dateMs: nowMs - uid * 1000,
      now: nowMs,
    })
  add(inbox.id, 1, [{ name: 'Alice Example', email: 'alice@example.com' }], [
    { name: 'Owner', email: 'owner@example.com' },
  ])
  add(inbox.id, 2, [{ name: 'Bob Builder', email: 'bob@example.com' }], [
    { name: 'Owner', email: 'owner@example.com' },
  ])
  add(inbox.id, 3, [{ name: 'Alice Example', email: 'alice@example.com' }], [
    { name: 'Owner', email: 'owner@example.com' },
  ])
  add(inbox.id, 4, [{ name: 'Carol Cc', email: 'carol@example.com' }], [
    { name: 'Owner', email: 'owner@example.com' },
  ], [{ name: 'Dave Cced', email: 'dave@example.com' }])
  add(trash.id, 5, [{ name: 'Deleted Person', email: 'deleted@example.com' }], [
    { name: 'Owner', email: 'owner@example.com' },
  ])
}

beforeEach(() => {
  db = openDatabase(':memory:')
  bootstrap(db)
  app = buildApp({
    config: loadConfig({
      MAILX_PUBLIC_URL: 'https://mail.xeroneon.dev',
      MAILX_ALLOW_SIGNUP: 'true',
      MAILX_LOG_LEVEL: 'silent',
      MAILX_DATA_DIR: '/tmp/mailx-unused',
    }),
    db,
    now: () => nowMs,
    logger: false,
    gateway: {} as MailGateway,
  })
})

describe('user settings + contacts', () => {
  it('returns default settings and persists signature/theme updates', async () => {
    const { cookie } = await signUp()
    const initial = await app.inject({
      method: 'GET',
      url: '/api/v1/settings',
      headers: { cookie },
    })
    expect(initial.statusCode).toBe(200)
    expect(initial.json()).toEqual({
      ok: true,
      data: { settings: { signature: '', theme: 'system' } },
    })

    const updated = await app.inject({
      method: 'PUT',
      url: '/api/v1/settings',
      headers: { cookie, origin: 'https://mail.xeroneon.dev' },
      payload: { signature: '— Sent from MailX', theme: 'light' },
    })
    expect(updated.statusCode).toBe(200)
    expect(updated.json()).toEqual({
      ok: true,
      data: { settings: { signature: '— Sent from MailX', theme: 'light' } },
    })

    const readBack = await app.inject({
      method: 'GET',
      url: '/api/v1/settings',
      headers: { cookie },
    })
    expect(readBack.json()).toEqual(updated.json())

    const partial = await app.inject({
      method: 'PUT',
      url: '/api/v1/settings',
      headers: { cookie, origin: 'https://mail.xeroneon.dev' },
      payload: { theme: 'dark' },
    })
    expect(partial.json()).toEqual({
      ok: true,
      data: { settings: { signature: '— Sent from MailX', theme: 'dark' } },
    })
  })

  it('rejects invalid settings updates and requires authentication', async () => {
    const unauth = await app.inject({ method: 'GET', url: '/api/v1/settings' })
    expect(unauth.statusCode).toBe(401)
    expect(unauth.json().error.code).toBe('auth_required')

    const { cookie } = await signUp()
    const empty = await app.inject({
      method: 'PUT',
      url: '/api/v1/settings',
      headers: { cookie, origin: 'https://mail.xeroneon.dev' },
      payload: {},
    })
    expect(empty.statusCode).toBe(400)

    const badTheme = await app.inject({
      method: 'PUT',
      url: '/api/v1/settings',
      headers: { cookie, origin: 'https://mail.xeroneon.dev' },
      payload: { theme: 'neon' },
    })
    expect(badTheme.statusCode).toBe(400)
  })

  it('derives contacts from history, ranks by frequency, excludes own/trash/spam and filters by query', async () => {
    const { cookie, userId } = await signUp()
    seedMail(userId)

    const all = await app.inject({
      method: 'GET',
      url: '/api/v1/contacts',
      headers: { cookie },
    })
    expect(all.statusCode).toBe(200)
    const contacts = all.json().data.contacts as Array<{ email: string; name: string; count: number }>
    expect(contacts.map((c) => c.email)).toEqual([
      'alice@example.com',
      'bob@example.com',
      'carol@example.com',
      'dave@example.com',
    ])
    expect(contacts[0]).toEqual({ email: 'alice@example.com', name: 'Alice Example', count: 2 })
    expect(contacts.some((c) => c.email === 'owner@example.com')).toBe(false)
    expect(contacts.some((c) => c.email === 'deleted@example.com')).toBe(false)

    const filtered = await app.inject({
      method: 'GET',
      url: '/api/v1/contacts?q=ali',
      headers: { cookie },
    })
    expect(filtered.json().data.contacts).toEqual([
      { email: 'alice@example.com', name: 'Alice Example', count: 2 },
    ])

    const limited = await app.inject({
      method: 'GET',
      url: '/api/v1/contacts?limit=1',
      headers: { cookie },
    })
    expect(limited.json().data.contacts).toHaveLength(1)
  })
})
