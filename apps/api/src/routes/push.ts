import {
  API_PREFIX,
  ERROR_CODES,
  registerPushRequestSchema,
  updatePushSettingsRequestSchema,
} from '@mailx/contract'
import {
  deletePushEndpoint,
  getNotificationPrefs,
  listPushEndpoints,
  type Db,
} from '@mailx/db'
import { newId } from '@mailx/core'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { fail, requireAuth, type AuthDeps } from '../auth.ts'
import { parseBody } from '../body.ts'
import type { ApiConfig } from '../config.ts'
import { upsertNotificationPrefs, upsertPushEndpoint } from '@mailx/db'
import type { PushNotifier } from '../mail/push.ts'

export type PushRouteDeps = {
  db: Db
  config: ApiConfig
  now: () => number
  authDeps: AuthDeps
  notifier: PushNotifier
}

export function registerPushRoutes(app: FastifyInstance, deps: PushRouteDeps): void {
  const { db, now, notifier } = deps

  const authUser = (req: FastifyRequest, reply: FastifyReply) => {
    const auth = requireAuth(req, reply, deps.authDeps)
    return auth ? auth.user : null
  }

  const settingsPayload = (userId: string) => {
    const prefs = getNotificationPrefs(db, userId)
    return {
      settings: {
        enabled: prefs.enabled,
        quietStart: prefs.quietStart,
        quietEnd: prefs.quietEnd,
        endpointCount: listPushEndpoints(db, userId).length,
        timezone: notifier.timeZone,
      },
    }
  }

  app.get(`${API_PREFIX}/push/settings`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    return reply.send({ ok: true, data: settingsPayload(user.id) })
  })

  app.put(`${API_PREFIX}/push/settings`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const parsed = parseBody(updatePushSettingsRequestSchema, req.body ?? {})
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const current = getNotificationPrefs(db, user.id)
    upsertNotificationPrefs(db, {
      userId: user.id,
      enabled: parsed.data.enabled ?? current.enabled,
      quietStart: parsed.data.quietStart ?? current.quietStart,
      quietEnd: parsed.data.quietEnd ?? current.quietEnd,
      now: now(),
    })
    return reply.send({ ok: true, data: settingsPayload(user.id) })
  })

  app.post(`${API_PREFIX}/push/register`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const parsed = parseBody(registerPushRequestSchema, req.body ?? {})
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const endpointUrl = parsed.data.endpoint.toLowerCase()
    if (!endpointUrl.startsWith('https://') && !endpointUrl.startsWith('http://')) {
      return fail(reply, 400, ERROR_CODES.validation, 'Push endpoint must be an http(s) URL.')
    }
    upsertPushEndpoint(db, {
      id: newId('pep'),
      userId: user.id,
      endpoint: parsed.data.endpoint,
      instance: parsed.data.instance,
      deviceName: parsed.data.deviceName ?? null,
      now: now(),
    })
    return reply.send({
      ok: true,
      data: { registered: true, endpointCount: listPushEndpoints(db, user.id).length },
    })
  })

  app.delete(`${API_PREFIX}/push/register`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const query = req.query as { instance?: string } | undefined
    const instance = typeof query?.instance === 'string' ? query.instance.trim() : ''
    if (!instance) {
      return fail(reply, 400, ERROR_CODES.validation, 'Provide the push instance to remove.')
    }
    deletePushEndpoint(db, user.id, instance)
    return reply.send({
      ok: true,
      data: { unregistered: true as const, endpointCount: listPushEndpoints(db, user.id).length },
    })
  })

  app.post(`${API_PREFIX}/push/test`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const result = await notifier.sendTest(user.id)
    return reply.send({ ok: true, data: result })
  })
}
