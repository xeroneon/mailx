import { beforeEach, describe, expect, it } from 'vitest'
import { bootstrap, openDatabase, type Db } from '@mailx/db'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let dir: string
let db: Db
let app: FastifyInstance
let cookie = ''
const fetchCalls: Array<{ url: string; init?: RequestInit }> = []
let contactsxResponses: Array<Response> = []

const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
  fetchCalls.push({ url: String(input), init })
  const next = contactsxResponses.shift()
  if (!next) throw new Error('ContactsX mock exhausted')
  return next
}) as typeof fetch

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

beforeEach(async () => {
  if (app) await app.close()
  if (dir) rmSync(dir, { recursive: true, force: true })
  fetchCalls.length = 0
  contactsxResponses = []
  dir = mkdtempSync(join(tmpdir(), 'mailx-contactsx-'))
  db = openDatabase(join(dir, 'test.db'))
  bootstrap(db)
  const config = loadConfig({
    MAILX_DATA_DIR: dir,
    MAILX_PUBLIC_URL: 'https://mail.xeroneon.dev',
    MAILX_ALLOW_SIGNUP: 'true',
    MAILX_CONTACTSX_URL: 'https://contacts.xeroneon.dev/',
    MAILX_CONTACTSX_TOKEN: 'cxs_test_token',
  })
  app = buildApp({ config, db, logger: false, contactsxFetch: mockFetch })
  await app.ready()
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/signup',
    headers: { origin: 'https://mail.xeroneon.dev' },
    payload: { email: 'owner@example.com', password: 'long-enough-password', client: 'browser' },
  })
  expect(res.statusCode).toBe(201)
  const raw = res.headers['set-cookie']
  const value = Array.isArray(raw) ? raw[0] : raw
  cookie = String(value).split(';')[0] ?? ''
})

describe('ContactsX integration', () => {
  it('merges ContactsX contacts into autocomplete results', async () => {
    contactsxResponses.push(
      jsonResponse({
        ok: true,
        data: {
          contacts: [
            { displayName: 'Alice ContactsX', primaryEmail: 'alice@contactsx.example' },
            { displayName: 'No Email', primaryEmail: '' },
          ],
        },
      }),
    )
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/contacts?q=alice&limit=6',
      headers: { cookie },
    })
    expect(res.statusCode).toBe(200)
    const contacts = res.json().data.contacts as Array<{ name: string; email: string }>
    expect(contacts).toEqual([
      { name: 'Alice ContactsX', email: 'alice@contactsx.example', count: 0 },
    ])
    expect(fetchCalls).toHaveLength(1)
    expect(fetchCalls[0]!.url).toBe(
      'https://contacts.xeroneon.dev/api/v1/contacts?q=alice&sort=name',
    )
    const headers = fetchCalls[0]!.init?.headers as Record<string, string>
    expect(headers.Authorization).toBe('Bearer cxs_test_token')
  })

  it('falls back to mail history when ContactsX is unreachable', async () => {
    contactsxResponses.push(jsonResponse({ ok: false, error: { message: 'down' } }, 502))
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/contacts?q=alice',
      headers: { cookie },
    })
    expect(res.statusCode).toBe(200)
    expect(Array.isArray(res.json().data.contacts)).toBe(true)
  })

  it('adds an unknown sender to ContactsX via quick add', async () => {
    contactsxResponses.push(
      jsonResponse(
        {
          ok: true,
          data: {
            created: true,
            contact: {
              id: 'cnt_1',
              displayName: 'Sender Person',
              emails: [{ label: 'other', value: 'sender@example.com', primary: true }],
            },
          },
        },
        201,
      ),
    )
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/contacts/add',
      headers: { cookie, origin: 'https://mail.xeroneon.dev' },
      payload: { email: 'sender@example.com', name: 'Sender Person' },
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().data).toEqual({
      contact: { name: 'Sender Person', email: 'sender@example.com', count: 0 },
      created: true,
    })
    expect(fetchCalls[0]!.url).toBe('https://contacts.xeroneon.dev/api/v1/contacts/quick')
    expect(fetchCalls[0]!.init?.method).toBe('POST')
    expect(JSON.parse(String(fetchCalls[0]!.init?.body))).toEqual({
      email: 'sender@example.com',
      name: 'Sender Person',
    })
  })

  it('reports upstream errors and validates email', async () => {
    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/contacts/add',
      headers: { cookie, origin: 'https://mail.xeroneon.dev' },
      payload: { email: 'not-an-email' },
    })
    expect(bad.statusCode).toBe(400)
    contactsxResponses.push(
      jsonResponse({ ok: false, error: { message: 'token read-only' } }, 403),
    )
    const err = await app.inject({
      method: 'POST',
      url: '/api/v1/contacts/add',
      headers: { cookie, origin: 'https://mail.xeroneon.dev' },
      payload: { email: 'sender@example.com' },
    })
    expect(err.statusCode).toBe(502)
    expect(err.json().error.code).toBe('upstream_error')
  })

  it('returns 503 when ContactsX is not configured', async () => {
    const dir2 = mkdtempSync(join(tmpdir(), 'mailx-contactsx-off-'))
    const db2 = openDatabase(join(dir2, 'test.db'))
    bootstrap(db2)
    const off = buildApp({
      config: loadConfig({ MAILX_DATA_DIR: dir2, MAILX_PUBLIC_URL: 'https://mail.xeroneon.dev', MAILX_ALLOW_SIGNUP: 'true' }),
      db: db2,
      logger: false,
    })
    await off.ready()
    const signup = await off.inject({
      method: 'POST',
      url: '/api/v1/auth/signup',
      headers: { origin: 'https://mail.xeroneon.dev' },
      payload: { email: 'off@example.com', password: 'long-enough-password', client: 'browser' },
    })
    const raw = signup.headers['set-cookie']
    const value = Array.isArray(raw) ? raw[0] : raw
    const offCookie = String(value).split(';')[0] ?? ''
    const res = await off.inject({
      method: 'POST',
      url: '/api/v1/contacts/add',
      headers: { cookie: offCookie, origin: 'https://mail.xeroneon.dev' },
      payload: { email: 'sender@example.com' },
    })
    expect(res.statusCode).toBe(503)
    await off.close()
    rmSync(dir2, { recursive: true, force: true })
  })

  it('maps ContactsX usage counts and records contact usage', async () => {
    contactsxResponses.push(
      jsonResponse({
        ok: true,
        data: {
          contacts: [
            { displayName: 'Frequent Contact', primaryEmail: 'freq@contactsx.example', useCount: 7 },
          ],
        },
      }),
    )
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/contacts?q=freq',
      headers: { cookie },
    })
    expect(res.statusCode).toBe(200)
    expect(res.json().data.contacts[0]).toMatchObject({
      name: 'Frequent Contact',
      email: 'freq@contactsx.example',
      count: 7,
    })

    contactsxResponses.push(jsonResponse({ ok: true, data: { updated: 1 } }))
    const used = await app.inject({
      method: 'POST',
      url: '/api/v1/contacts/used',
      headers: { cookie, origin: 'https://mail.xeroneon.dev' },
      payload: { email: 'freq@contactsx.example' },
    })
    expect(used.statusCode).toBe(200)
    expect(used.json().data.updated).toBe(1)
    const lastCall = fetchCalls[fetchCalls.length - 1]!
    expect(lastCall.url).toBe('https://contacts.xeroneon.dev/api/v1/contacts/touch')
    expect(JSON.parse(String(lastCall.init?.body))).toEqual({ email: 'freq@contactsx.example' })
  })
})
