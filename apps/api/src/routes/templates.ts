import {
  API_PREFIX,
  ERROR_CODES,
  createTemplateRequestSchema,
  updateTemplateRequestSchema,
} from '@mailx/contract'
import { newId } from '@mailx/core'
import {
  createTemplate,
  deleteTemplate,
  getTemplate,
  listTemplates,
  updateTemplate,
  type Db,
  type Template,
} from '@mailx/db'
import { iso } from '../serialize-util.ts'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { fail, requireAuth, type AuthDeps } from '../auth.ts'
import { parseBody } from '../body.ts'

export type TemplatesRouteDeps = { db: Db; now: () => number; authDeps: AuthDeps }

function serializeTemplate(template: Template) {
  return {
    id: template.id,
    name: template.name,
    subject: template.subject,
    body: template.body,
    createdAt: iso(template.createdAt),
    updatedAt: iso(template.updatedAt),
  }
}

/** User-defined message templates (M6). */
export function registerTemplateRoutes(app: FastifyInstance, deps: TemplatesRouteDeps): void {
  const { db, now } = deps

  const authUser = (req: FastifyRequest, reply: FastifyReply) => {
    const auth = requireAuth(req, reply, deps.authDeps)
    return auth ? auth.user : null
  }

  app.get(`${API_PREFIX}/templates`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    return reply.send({
      ok: true,
      data: { templates: listTemplates(db, user.id).map(serializeTemplate) },
    })
  })

  app.post(`${API_PREFIX}/templates`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const parsed = parseBody(createTemplateRequestSchema, req.body ?? {})
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const template = createTemplate(db, {
      id: newId('tpl'),
      userId: user.id,
      name: parsed.data.name,
      subject: parsed.data.subject ?? '',
      body: parsed.data.body ?? '',
      now: now(),
    })
    return reply.code(201).send({
      ok: true,
      data: { template: serializeTemplate(template) },
    })
  })

  app.patch(`${API_PREFIX}/templates/:id`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const id = (req.params as { id?: string }).id ?? ''
    if (!getTemplate(db, id, user.id)) {
      return fail(reply, 404, ERROR_CODES.notFound, 'Template not found.')
    }
    const parsed = parseBody(updateTemplateRequestSchema, req.body ?? {})
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const template = updateTemplate(db, {
      id,
      userId: user.id,
      name: parsed.data.name,
      subject: parsed.data.subject,
      body: parsed.data.body,
      now: now(),
    })
    if (!template) return fail(reply, 404, ERROR_CODES.notFound, 'Template not found.')
    return reply.send({ ok: true, data: { template: serializeTemplate(template) } })
  })

  app.delete(`${API_PREFIX}/templates/:id`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const id = (req.params as { id?: string }).id ?? ''
    if (!deleteTemplate(db, id, user.id)) {
      return fail(reply, 404, ERROR_CODES.notFound, 'Template not found.')
    }
    return reply.send({ ok: true, data: { deleted: true as const } })
  })
}
