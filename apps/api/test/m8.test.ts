import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { FastifyInstance } from 'fastify'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { bootstrap, openDatabase, type Db } from '@mailx/db'
import { buildApp } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'

let db: Db
let app: FastifyInstance
let dataDir: string
let nowMs = Date.UTC(2026, 11, 28, 12, 0, 0)
const origin = 'https://mail.xeroneon.dev'

function makeApp(env: Record<string, string> = {}) {
  const config = loadConfig({
    MAILX_PUBLIC_URL: origin,
    MAILX_ALLOW_SIGNUP: 'true',
    MAILX_LOG_LEVEL: 'silent',
    MAILX_DATA_DIR: dataDir,
    ...env,
  })
  app = buildApp({
    config,
    db,
    now: () => nowMs,
    logger: false,
    gateway: {
      verifyLogin: async () => undefined,
      listFolders: async () => [],
      fetchEnvelopes: async () => [],
      fetchBody: async () => null,
      setSeen: async () => undefined,
      appendMessage: async () => ({ uid: null }),
      deleteMessages: async () => undefined,
      setFlagged: async () => undefined,
      moveMessage: async () => undefined,
    },
  })
}

beforeEach(() => {
  nowMs = Date.UTC(2026, 11, 28, 12, 0, 0)
  db = openDatabase(':memory:')
  bootstrap(db)
  dataDir = mkdtempSync(join(tmpdir(), 'mailx-m8-test-'))
  makeApp({
    MAILX_AUTH_MAX_ATTEMPTS: '3',
    MAILX_AUTH_IP_MAX_ATTEMPTS: '10',
    MAILX_AUTH_WINDOW_MS: '60000',
    MAILX_AUTH_LOCKOUT_MS: '60000',
  })
})

afterEach(async () => {
  await app?.close()
  rmSync(dataDir, { recursive: true, force: true })
})

async function signup(email = 'owner@example.com') {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/signup',
    headers: { origin },
    payload: { email, password: 'long-enough-password', client: 'browser' },
  })
  expect(res.statusCode).toBe(201)
  return {
    cookie: String(res.headers['set-cookie']).split(';')[0] ?? '',
    session: res.json().data.session as { id: string },
    user: res.json().data.user as { id: string },
  }
}

async function login(payload: Record<string, unknown>) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { origin },
    payload,
  })
}

describe('M8 auth rate limiting', () => {
  it('locks out repeated bad logins with 429 + Retry-After and unlocks after lockout', async () => {
    await signup('locked@example.com')
    for (let i = 0; i < 3; i += 1) {
      const bad = await login({ email: 'locked@example.com', password: 'wrong-password' })
      expect(bad.statusCode).toBe(401)
    }
    const blocked = await login({ email: 'locked@example.com', password: 'wrong-password' })
    expect(blocked.statusCode).toBe(429)
    expect(blocked.headers['retry-after']).toBe('60')
    expect(blocked.json().error.code).toBe('rate_limited')

    // Even the correct password is rejected while the account bucket is locked.
    const stillBlocked = await login({
      email: 'locked@example.com',
      password: 'long-enough-password',
    })
    expect(stillBlocked.statusCode).toBe(429)

    nowMs += 61_000
    const unlocked = await login({
      email: 'locked@example.com',
      password: 'long-enough-password',
    })
    expect(unlocked.statusCode).toBe(200)
  })

  it('resets the failure bucket after a successful login', async () => {
    await signup('reset@example.com')
    for (let i = 0; i < 2; i += 1) {
      expect((await login({ email: 'reset@example.com', password: 'nope' })).statusCode).toBe(401)
    }
    expect(
      (await login({ email: 'reset@example.com', password: 'long-enough-password' })).statusCode,
    ).toBe(200)
    // Two more failures must not trip the 3-attempt limit because of the reset.
    for (let i = 0; i < 2; i += 1) {
      expect((await login({ email: 'reset@example.com', password: 'nope' })).statusCode).toBe(401)
    }
    expect((await login({ email: 'reset@example.com', password: 'long-enough-password' })).statusCode).toBe(200)
  })
})

describe('M8 API token scope + expiry', () => {
  it('creates read-only tokens that can GET but cannot mutate, and expire on time', async () => {
    const { cookie } = await signup()
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/tokens',
      headers: { cookie, origin },
      payload: { name: 'readonly-script', scope: 'read_only', expiresInDays: 1 },
    })
    expect(created.statusCode).toBe(201)
    const token = created.json().data.token as {
      scope: string
      expiresAt: string
      revokedAt: string | null
    }
    expect(token.scope).toBe('read_only')
    expect(token.expiresAt).toBe(new Date(nowMs + 86_400_000).toISOString())
    const plain = created.json().data.plainToken as string

    const list = await app.inject({
      method: 'GET',
      url: '/api/v1/tokens',
      headers: { cookie },
    })
    expect(list.json().data.tokens[0]).toMatchObject({ scope: 'read_only', expiresAt: token.expiresAt })

    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${plain}` },
    })
    expect(me.statusCode).toBe(200)

    const denied = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { authorization: `Bearer ${plain}`, origin },
    })
    expect(denied.statusCode).toBe(403)
    expect(denied.json().error.code).toBe('forbidden')
    expect(denied.json().error.message).toContain('read-only')

    const deniedDraft = await app.inject({
      method: 'POST',
      url: '/api/v1/templates',
      headers: { authorization: `Bearer ${plain}`, origin },
      payload: { name: 'nope' },
    })
    expect(deniedDraft.statusCode).toBe(403)

    nowMs += 86_400_001
    const expired = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${plain}` },
    })
    expect(expired.statusCode).toBe(401)
  })

  it('defaults old/existing token requests to full access with no expiry', async () => {
    const { cookie } = await signup()
    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/tokens',
      headers: { cookie, origin },
      payload: { name: 'full-token' },
    })
    expect(created.statusCode).toBe(201)
    expect(created.json().data.token).toMatchObject({ scope: 'full', expiresAt: null })
  })
})

describe('M8 active sessions', () => {
  it('lists browser + device sessions, revokes another device, protects current + foreign sessions', async () => {
    const { cookie, session: browserSession, user } = await signup()
    const deviceLogin = await login({
      email: 'owner@example.com',
      password: 'long-enough-password',
      client: 'device',
      deviceName: 'Pixel 9',
    })
    expect(deviceLogin.statusCode).toBe(200)
    const deviceData = deviceLogin.json().data as {
      session: { id: string }
      token: string
    }

    const list = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/sessions',
      headers: { cookie },
    })
    expect(list.statusCode).toBe(200)
    const sessions = list.json().data.sessions as Array<{
      id: string
      kind: string
      deviceName: string | null
      current: boolean
    }>
    expect(sessions).toHaveLength(2)
    expect(sessions.find((s) => s.id === browserSession.id)).toMatchObject({
      kind: 'browser',
      current: true,
    })
    expect(sessions.find((s) => s.id === deviceData.session.id)).toMatchObject({
      kind: 'device',
      deviceName: 'Pixel 9',
      current: false,
    })

    const selfRevoke = await app.inject({
      method: 'DELETE',
      url: `/api/v1/auth/sessions/${browserSession.id}`,
      headers: { cookie, origin },
    })
    expect(selfRevoke.statusCode).toBe(400)

    const revoke = await app.inject({
      method: 'DELETE',
      url: `/api/v1/auth/sessions/${deviceData.session.id}`,
      headers: { cookie, origin },
    })
    expect(revoke.statusCode).toBe(200)
    const deadDevice = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${deviceData.token}` },
    })
    expect(deadDevice.statusCode).toBe(401)

    // Foreign session ids are 404, never 403.
    const other = await signup('other@example.com')
    const foreign = await app.inject({
      method: 'DELETE',
      url: `/api/v1/auth/sessions/${browserSession.id}`,
      headers: { cookie: other.cookie, origin },
    })
    expect(foreign.statusCode).toBe(404)
    expect(other.user.id).not.toBe(user.id)
  })
})
