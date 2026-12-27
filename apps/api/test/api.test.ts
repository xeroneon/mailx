import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { bootstrap, openDatabase, type Db } from '@mailx/db'
import { buildApp } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'

let db: Db
let app: FastifyInstance
let nowMs = 1_766_000_000_000

function configWith(overrides: Record<string, string> = {}) {
  return loadConfig({
    MAILX_PUBLIC_URL: 'http://localhost:3300',
    MAILX_ALLOW_SIGNUP: 'true',
    MAILX_LOG_LEVEL: 'silent',
    ...overrides,
  })
}

function makeApp(overrides: Record<string, string> = {}) {
  const config = configWith(overrides)
  app = buildApp({ config, db, now: () => nowMs, logger: false })
  return app
}

function cookieFrom(res: { headers: Record<string, unknown> }): string {
  const raw = res.headers['set-cookie']
  const value = Array.isArray(raw) ? String(raw[0]) : String(raw ?? '')
  return value.split(';')[0] ?? ''
}

beforeEach(() => {
  db = openDatabase(':memory:')
  bootstrap(db)
})

afterEach(async () => {
  await app?.close()
})

describe('health', () => {
  it('answers the contract health envelope', async () => {
    makeApp()
    const res = await app.inject({ method: 'GET', url: '/api/v1/health' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toEqual({
      ok: true,
      data: {
        name: 'mailx',
        version: '2.4.0',
        status: 'ok',
        time: new Date(nowMs).toISOString(),
      },
    })
  })
})

describe('browser auth (cookie)', () => {
  it('signs up, sets an HttpOnly cookie, never returns a token in the body', async () => {
    makeApp()
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/signup',
      payload: { email: 'Xeroneon@Xeroneon.dev', password: 'correct horse battery' },
    })
    expect(res.statusCode).toBe(201)
    const body = res.json()
    expect(body.ok).toBe(true)
    expect(body.data.user.email).toBe('xeroneon@xeroneon.dev')
    expect(body.data.user.role).toBe('admin')
    expect(body.data.token).toBeUndefined()
    const rawCookie = String(res.headers['set-cookie'])
    expect(rawCookie).toContain('mx_session=')
    expect(rawCookie).toContain('HttpOnly')
    expect(rawCookie).toContain('SameSite=Lax')

    const cookie = cookieFrom(res)
    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie } })
    expect(me.statusCode).toBe(200)
    expect(me.json().data.user.email).toBe('xeroneon@xeroneon.dev')

    // Cookie-authenticated mutation without a matching Origin is rejected (CSRF).
    const badLogout = await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: { cookie } })
    expect(badLogout.statusCode).toBe(403)
    expect(badLogout.json().error.code).toBe('csrf_rejected')

    const logout = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie, origin: 'http://localhost:3300', host: 'localhost:3300' },
    })
    expect(logout.statusCode).toBe(200)
    const after = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie } })
    expect(after.statusCode).toBe(401)
  })

  it('rejects duplicate emails, wrong passwords and malformed input', async () => {
    makeApp()
    const payload = { email: 'a@example.com', password: 'long-enough-password' }
    await app.inject({ method: 'POST', url: '/api/v1/auth/signup', payload })
    const dup = await app.inject({ method: 'POST', url: '/api/v1/auth/signup', payload })
    expect(dup.statusCode).toBe(409)
    expect(dup.json().error.code).toBe('email_taken')

    const badLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'a@example.com', password: 'wrong password' },
    })
    expect(badLogin.statusCode).toBe(401)
    expect(badLogin.json().error.code).toBe('invalid_credentials')

    const badEmail = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/signup',
      payload: { email: 'nope', password: 'long-enough-password' },
    })
    expect(badEmail.statusCode).toBe(400)

    const shortPw = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/signup',
      payload: { email: 'b@example.com', password: 'short' },
    })
    expect(shortPw.statusCode).toBe(400)
    expect(shortPw.json().error.code).toBe('validation_error')
  })

  it('requires auth for me and reports unknown routes as not_found', async () => {
    makeApp()
    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me' })
    expect(me.statusCode).toBe(401)
    expect(me.json().error.code).toBe('auth_required')

    const missing = await app.inject({ method: 'GET', url: '/api/v1/nope' })
    expect(missing.statusCode).toBe(404)
    expect(missing.json().error.code).toBe('not_found')
  })

  it('locks signup after the first account when MAILX_ALLOW_SIGNUP=false', async () => {
    makeApp({ MAILX_ALLOW_SIGNUP: 'false' })
    const first = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/signup',
      payload: { email: 'first@example.com', password: 'long-enough-password' },
    })
    expect(first.statusCode).toBe(201)
    const second = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/signup',
      payload: { email: 'second@example.com', password: 'long-enough-password' },
    })
    expect(second.statusCode).toBe(403)
    expect(second.json().error.code).toBe('signup_disabled')
  })
})

describe('device auth (bearer)', () => {
  it('returns a device bearer token, accepts it on /auth/me, and revokes it on logout', async () => {
    makeApp()
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/signup',
      payload: {
        email: 'phone@example.com',
        password: 'long-enough-password',
        client: 'device',
        deviceName: 'Pixel',
      },
    })
    expect(res.statusCode).toBe(201)
    const body = res.json()
    expect(body.data.session.kind).toBe('device')
    expect(body.data.session.deviceName).toBe('Pixel')
    expect(typeof body.data.token).toBe('string')
    expect(body.data.token.startsWith('mxs_')).toBe(true)
    expect(res.headers['set-cookie']).toBeUndefined()

    const auth = { authorization: `Bearer ${body.data.token}` }
    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: auth })
    expect(me.statusCode).toBe(200)
    expect(me.json().data.user.email).toBe('phone@example.com')

    const logout = await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers: auth })
    expect(logout.statusCode).toBe(200)
    expect(logout.json()).toEqual({ ok: true, data: { revoked: true } })

    const after = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: auth })
    expect(after.statusCode).toBe(401)
  })

  it('rejects bogus and expired bearer tokens', async () => {
    makeApp()
    const bogus = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: 'Bearer mxs_not-a-real-token' },
    })
    expect(bogus.statusCode).toBe(401)

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'none@example.com', password: 'x' },
    })
    expect(res.statusCode).toBe(401)

    // Sign up device, then jump time past the session TTL.
    const su = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/signup',
      payload: { email: 'exp@example.com', password: 'long-enough-password', client: 'device' },
    })
    const token = su.json().data.token
    nowMs += 31 * 24 * 60 * 60 * 1000
    const expired = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${token}` },
    })
    expect(expired.statusCode).toBe(401)
  })
})
