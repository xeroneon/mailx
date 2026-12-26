import { API_PREFIX, ERROR_CODES, updateSettingsRequestSchema } from '@mailx/contract'
import { getUserSettings, listContactsForUser, upsertUserSettings } from '@mailx/db'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { fail, requireAuth, type AuthDeps } from '../auth.ts'
import { parseBody } from '../body.ts'
import type { Db } from '@mailx/db'

export type SettingsRouteDeps = {
  db: Db
  now: () => number
  authDeps: AuthDeps
}

type ContactsQuery = { q?: string; limit?: string }

/** Per-user client settings and history-derived contacts (M5). */
export function registerSettingsRoutes(app: FastifyInstance, deps: SettingsRouteDeps): void {
  const { db, now } = deps

  const authUser = (req: FastifyRequest, reply: FastifyReply) => {
    const auth = requireAuth(req, reply, deps.authDeps)
    return auth ? auth.user : null
  }

  app.get(`${API_PREFIX}/settings`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const settings = getUserSettings(db, user.id)
    return reply.send({
      ok: true,
      data: { settings: { signature: settings.signature, theme: settings.theme } },
    })
  })

  app.put(`${API_PREFIX}/settings`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const parsed = parseBody(updateSettingsRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const settings = upsertUserSettings(db, user.id, parsed.data, now())
    return reply.send({
      ok: true,
      data: { settings: { signature: settings.signature, theme: settings.theme } },
    })
  })

  app.get(`${API_PREFIX}/contacts`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const query = (req.query ?? {}) as ContactsQuery
    const q = typeof query.q === 'string' ? query.q.slice(0, 120) : ''
    const parsedLimit = Number.parseInt(query.limit ?? '', 10)
    const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : 8
    const contacts = listContactsForUser(db, user.id, q, limit)
    return reply.send({ ok: true, data: { contacts } })
  })
}
