import { beforeEach, describe, expect, it } from 'vitest'
import { bootstrap, createUser, getNotificationPrefs, openDatabase, upsertNotificationPrefs, upsertPushEndpoint, type Db } from '@mailx/db'
import { hashPassword, newId } from '@mailx/core'
import type { FastifyInstance } from 'fastify'
import { buildApp } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'
import { PushNotifier, isQuietNow, minutesInTimeZone, type NewMailEvent } from '../src/mail/push.ts'
import type { MailGateway } from '../src/mail/types.ts'

let db: Db
let app: FastifyInstance
let calls: Array<{ url: string; headers: Record<string, string>; body: string }> = []
let fetchOk = true
let nowMs = Date.UTC(2026, 11, 26, 18, 0, 0) // 10:00 America/Los_Angeles

function makeNotifier(overrides: { timeZone?: string; now?: () => number } = {}) {
  return new PushNotifier({
    db,
    timeoutMs: 1500,
    publicUrl: 'https://mail.xeroneon.dev',
    timeZone: overrides.timeZone ?? 'America/Los_Angeles',
    now: overrides.now ?? (() => nowMs),
    fetchImpl: async (url, init) => {
      calls.push({
        url,
        headers: init?.headers ?? {},
        body: init?.body ?? '',
      })
      return { ok: fetchOk, status: fetchOk ? 200 : 500 }
    },
  })
}

function seedUser(): { userId: string; email: string } {
  const userId = newId('usr')
  const email = `owner-${userId}@example.com`
  createUser(db, {
    id: userId,
    email,
    displayName: 'Owner',
    passwordHash: hashPassword('long-enough-password'),
    createdAt: nowMs,
  })
  return { userId, email }
}

function eventFor(userId: string, email: string, id = 'msg_test1'): NewMailEvent {
  return {
    userId,
    accountId: 'acc_test',
    messageId: id,
    senderName: 'Alice Example',
    senderEmail: 'alice@example.com',
    subject: 'Lunch tomorrow?',
  }
}

beforeEach(() => {
  db = openDatabase(':memory:')
  bootstrap(db)
  calls = []
  fetchOk = true
  app = buildApp({
    config: loadConfig({
      MAILX_PUBLIC_URL: 'https://mail.xeroneon.dev',
      MAILX_ALLOW_SIGNUP: 'true',
      MAILX_LOG_LEVEL: 'silent',
      MAILX_DATA_DIR: '/tmp/mailx-unused',
      MAILX_TIMEZONE: 'America/Los_Angeles',
    }),
    db,
    now: () => nowMs,
    logger: false,
    gateway: {} as MailGateway,
    notifier: makeNotifier(),
  })
})

describe('UnifiedPush notifier', () => {
  it('evaluates quiet hours in the configured timezone, including midnight wrap', () => {
    expect(minutesInTimeZone(Date.UTC(2026, 11, 26, 7, 30, 0), 'America/Los_Angeles')).toBe(23 * 60 + 30)
    expect(isQuietNow({ quietStart: '22:00', quietEnd: '07:00' }, Date.UTC(2026, 11, 26, 7, 30, 0), 'America/Los_Angeles')).toBe(true)
    expect(isQuietNow({ quietStart: '22:00', quietEnd: '07:00' }, Date.UTC(2026, 11, 26, 18, 0, 0), 'America/Los_Angeles')).toBe(false)
    expect(isQuietNow({ quietStart: '12:00', quietEnd: '13:00' }, Date.UTC(2026, 11, 26, 20, 15, 0), 'America/Los_Angeles')).toBe(true)
    expect(isQuietNow({ quietStart: '09:00', quietEnd: '09:00' }, Date.UTC(2026, 11, 26, 18, 0, 0), 'America/Los_Angeles')).toBe(false)
  })

  it('publishes JSON payloads to each endpoint and dedupes retries per message', async () => {
    const { userId } = seedUser()
    const other = seedUser()
    upsertPushEndpoint(db, {
      id: newId('pep'),
      userId,
      endpoint: 'https://ntfy.xeroneon.dev/up-phone-one',
      instance: 'mailx-phone',
      deviceName: 'Pixel',
      now: nowMs,
    })
    upsertPushEndpoint(db, {
      id: newId('pep'),
      userId,
      endpoint: 'https://ntfy.xeroneon.dev/up-tablet',
      instance: 'mailx-tablet',
      now: nowMs,
    })
    // User's own mail should never push; another user's endpoints are not touched.
    upsertPushEndpoint(db, {
      id: newId('pep'),
      userId: other.userId,
      endpoint: 'https://ntfy.xeroneon.dev/up-other',
      instance: 'mailx-other',
      now: nowMs,
    })
    const prefs = getNotificationPrefs(db, userId)
    expect(prefs).toMatchObject({ enabled: true, quietStart: '22:00', quietEnd: '07:00' })

    const notifier = makeNotifier()
    const first = await notifier.notifyNewMail([eventFor(userId, 'xeroneon@xeroneon.dev')])
    expect(first).toEqual({ sent: 2, skipped: 0, failed: 0 })
    expect(calls.map((call) => call.url).sort()).toEqual([
      'https://ntfy.xeroneon.dev/up-phone-one',
      'https://ntfy.xeroneon.dev/up-tablet',
    ])
    const payload = JSON.parse(calls[0]!.body) as Record<string, string>
    expect(payload).toMatchObject({
      title: 'Alice Example',
      message: 'Lunch tomorrow?',
      messageId: 'msg_test1',
      url: 'https://mail.xeroneon.dev/?message=msg_test1',
    })
    expect(calls[0]!.headers['Content-Type']).toBe('application/json')

    const again = await notifier.notifyNewMail([eventFor(userId, 'xeroneon@xeroneon.dev')])
    expect(again.sent).toBe(0)
    expect(again.skipped).toBe(2)
    expect(calls).toHaveLength(2)
  })

  it('suppresses during quiet hours and when notifications are disabled', async () => {
    const { userId } = seedUser()
    upsertPushEndpoint(db, {
      id: newId('pep'),
      userId,
      endpoint: 'https://ntfy.xeroneon.dev/up-phone',
      instance: 'mailx-phone',
      now: nowMs,
    })
    // 23:30 PST is inside default 22:00-07:00 quiet hours.
    const quietNotifier = makeNotifier({ now: () => Date.UTC(2026, 11, 26, 7, 30, 0) })
    expect(await quietNotifier.notifyNewMail([eventFor(userId, 'x')])).toEqual({
      sent: 0,
      skipped: 1,
      failed: 0,
    })
    expect(calls).toHaveLength(0)

    upsertNotificationPrefs(db, {
      userId,
      enabled: false,
      quietStart: '22:00',
      quietEnd: '07:00',
      now: nowMs,
    })
    expect(await makeNotifier().notifyNewMail([eventFor(userId, 'x')])).toMatchObject({ sent: 0, skipped: 1 })
    expect(calls).toHaveLength(0)

    upsertNotificationPrefs(db, {
      userId,
      enabled: true,
      quietStart: '23:00',
      quietEnd: '06:00',
      now: nowMs,
    })
    expect(await makeNotifier().notifyNewMail([eventFor(userId, 'x', 'msg_test2')])).toMatchObject({ sent: 1 })
    expect(calls).toHaveLength(1)
  })
})

describe('push routes', () => {
  async function signup(): Promise<{ cookie: string; userId: string }> {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/signup',
      payload: { email: 'push@example.com', password: 'long-enough-password', displayName: 'Push' },
    })
    expect(res.statusCode).toBe(201)
    const raw = res.headers['set-cookie']
    const cookie = (Array.isArray(raw) ? String(raw[0]) : String(raw ?? '')).split(';')[0] ?? ''
    const userId = (res.json().data.user as { id: string }).id
    return { cookie, userId }
  }

  it('registers endpoints, updates settings and sends a test push', async () => {
    const { cookie } = await signup()
    const headers = { cookie, origin: 'https://mail.xeroneon.dev', host: 'mail.xeroneon.dev' }
    const initial = await app.inject({ method: 'GET', url: '/api/v1/push/settings', headers })
    expect(initial.statusCode).toBe(200)
    expect(initial.json().data.settings).toMatchObject({
      enabled: true,
      quietStart: '22:00',
      quietEnd: '07:00',
      endpointCount: 0,
      timezone: 'America/Los_Angeles',
    })

    const registered = await app.inject({
      method: 'POST',
      url: '/api/v1/push/register',
      headers,
      payload: {
        endpoint: 'https://ntfy.xeroneon.dev/up-phone',
        instance: 'mailx-phone',
        deviceName: 'Pixel 9',
      },
    })
    expect(registered.statusCode).toBe(200)
    expect(registered.json().data).toEqual({ registered: true, endpointCount: 1 })
    // Re-registering the same instance updates the endpoint, doesn't add a row.
    const updated = await app.inject({
      method: 'POST',
      url: '/api/v1/push/register',
      headers,
      payload: { endpoint: 'https://ntfy.xeroneon.dev/up-phone2', instance: 'mailx-phone' },
    })
    expect(updated.json().data.endpointCount).toBe(1)
    expect(calls).toHaveLength(0)

    const updatedPrefs = await app.inject({
      method: 'PUT',
      url: '/api/v1/push/settings',
      headers,
      payload: { enabled: true, quietStart: '21:30', quietEnd: '06:15' },
    })
    expect(updatedPrefs.statusCode).toBe(200)
    expect(updatedPrefs.json().data.settings).toMatchObject({
      enabled: true,
      quietStart: '21:30',
      quietEnd: '06:15',
      endpointCount: 1,
    })
    const badTime = await app.inject({
      method: 'PUT',
      url: '/api/v1/push/settings',
      headers,
      payload: { quietStart: '25:00' },
    })
    expect(badTime.statusCode).toBe(400)

    const tested = await app.inject({ method: 'POST', url: '/api/v1/push/test', headers, payload: {} })
    expect(tested.statusCode).toBe(200)
    expect(tested.json().data).toEqual({ sent: 1, failed: 0 })
    expect(calls[0]!.url).toBe('https://ntfy.xeroneon.dev/up-phone2')
    expect(JSON.parse(calls[0]!.body).message).toBe('Push notifications are working.')
    expect(calls[0]!.headers['X-Title']).toContain('Test notification')

    const removed = await app.inject({
      method: 'DELETE',
      url: '/api/v1/push/register?instance=mailx-phone',
      headers,
    })
    expect(removed.statusCode).toBe(200)
    expect(removed.json().data.endpointCount).toBe(0)
    const badEndpoint = await app.inject({
      method: 'POST',
      url: '/api/v1/push/register',
      headers,
      payload: { endpoint: 'ftp://example.com/x', instance: 'x' },
    })
    expect(badEndpoint.statusCode).toBe(400)
  })
})
