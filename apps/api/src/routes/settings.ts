import {
  API_PREFIX,
  ERROR_CODES,
  addContactRequestSchema,
  contactUsedRequestSchema,
  importDataRequestSchema,
  updateSettingsRequestSchema,
} from '@mailx/contract'
import { newId } from '@mailx/core'
import {
  createTemplate,
  getUserSettings,
  listContactsForUser,
  listTemplates,
  updateTemplate,
  upsertUserSettings,
} from '@mailx/db'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { fail, requireAuth, type AuthDeps } from '../auth.ts'
import type { ContactsXClient } from '../contactsx.ts'
import { parseBody } from '../body.ts'
import { iso } from '../serialize-util.ts'
import type { Db } from '@mailx/db'

export type SettingsRouteDeps = {
  db: Db
  now: () => number
  authDeps: AuthDeps
  contactsx?: ContactsXClient | null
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
    const limit = Math.max(1, Math.min(Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : 8, 25))
    const history = listContactsForUser(db, user.id, q, limit)
    let external: Array<{ name: string; email: string; count: number }> = []
    if (deps.contactsx && q.trim()) {
      try {
        external = await deps.contactsx.searchContacts(q, limit)
      } catch {
        // ContactsX being unreachable must never break compose autocomplete.
        external = []
      }
    }
    const byEmail = new Map<string, { name: string; email: string; count: number }>()
    for (const c of history) byEmail.set(c.email.toLowerCase(), c)
    for (const c of external) {
      const key = c.email.toLowerCase()
      if (!byEmail.has(key)) byEmail.set(key, c)
    }
    const needle = q.trim().toLowerCase()
    const score = (c: { name: string; email: string; count: number }): number => {
      const email = c.email.toLowerCase()
      const name = c.name.toLowerCase()
      let s = Math.min(c.count, 50)
      if (needle) {
        if (name === needle || email === needle) s += 100
        else if (name.startsWith(needle)) s += 30
        else if (email.startsWith(needle)) s += 20
        else if (name.includes(needle)) s += 10
        else if (email.includes(needle)) s += 5
      }
      return s
    }
    const contacts = [...byEmail.values()]
      .sort(
        (a, b) =>
          score(b) - score(a) ||
          (a.name || a.email).localeCompare(b.name || b.email, undefined, { sensitivity: 'base' }),
      )
      .slice(0, limit)
    return reply.send({ ok: true, data: { contacts } })
  })

  app.post(`${API_PREFIX}/contacts/add`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const parsed = parseBody(addContactRequestSchema, req.body ?? {})
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid contact request.', parsed.details)
    }
    const email = parsed.data.email.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return fail(reply, 400, ERROR_CODES.validation, 'Enter a valid email address.')
    }
    if (!deps.contactsx) {
      return fail(reply, 503, ERROR_CODES.upstreamError, 'ContactsX integration is not configured.')
    }
    try {
      const saved = await deps.contactsx.quickAdd({
        email,
        ...(parsed.data.name?.trim() ? { name: parsed.data.name.trim() } : {}),
      })
      return reply.send({
        ok: true as const,
        data: {
          contact: { name: saved.name || parsed.data.name?.trim() || saved.email, email: saved.email, count: 0 },
          created: saved.created,
        },
      })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'ContactsX request failed.'
      return fail(reply, 502, ERROR_CODES.upstreamError, message)
    }
  })

  app.post(`${API_PREFIX}/contacts/used`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const parsed = parseBody(contactUsedRequestSchema, req.body ?? {})
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid contact-used request.', parsed.details)
    }
    const email = parsed.data.email.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return fail(reply, 400, ERROR_CODES.validation, 'Enter a valid email address.')
    }
    if (!deps.contactsx) {
      return fail(reply, 503, ERROR_CODES.upstreamError, 'ContactsX integration is not configured.')
    }
    try {
      const result = await deps.contactsx.recordUse(email)
      return reply.send({ ok: true as const, data: { updated: result.updated } })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'ContactsX request failed.'
      return fail(reply, 502, ERROR_CODES.upstreamError, message)
    }
  })

  // Export never includes credentials, session tokens, API token hashes or mail content.
  app.get(`${API_PREFIX}/export`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const settings = getUserSettings(db, user.id)
    return reply.send({
      ok: true,
      data: {
        exportedAt: iso(now()),
        settings: { signature: settings.signature, theme: settings.theme },
        templates: listTemplates(db, user.id).map((template) => ({
          name: template.name,
          subject: template.subject,
          body: template.body,
        })),
      },
    })
  })

  app.post(`${API_PREFIX}/import`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const parsed = parseBody(importDataRequestSchema, req.body ?? {})
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const ts = now()
    const settingsUpdated = parsed.data.settings !== undefined
    if (parsed.data.settings) {
      upsertUserSettings(db, user.id, parsed.data.settings, ts)
    }
    let templatesImported = 0
    if (parsed.data.templates) {
      const existing = listTemplates(db, user.id)
      for (const item of parsed.data.templates) {
        const match = existing.find(
          (template) => template.name.toLowerCase() === item.name.toLowerCase(),
        )
        if (match) {
          updateTemplate(db, {
            id: match.id,
            userId: user.id,
            name: item.name,
            subject: item.subject ?? '',
            body: item.body ?? '',
            now: ts,
          })
        } else {
          createTemplate(db, {
            id: newId('tpl'),
            userId: user.id,
            name: item.name,
            subject: item.subject ?? '',
            body: item.body ?? '',
            now: ts,
          })
        }
        templatesImported += 1
      }
    }
    return reply.send({
      ok: true,
      data: { settingsUpdated, templatesImported },
    })
  })
}
