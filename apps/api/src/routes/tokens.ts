import {
  API_PREFIX,
  ERROR_CODES,
  createApiTokenRequestSchema,
} from '@mailx/contract'
import { newApiToken, newId } from '@mailx/core'
import {
  createApiToken,
  listApiTokens,
  revokeApiToken,
  type ApiToken,
  type Db,
} from '@mailx/db'
import { hashToken } from '@mailx/core'
import { iso } from '../serialize-util.ts'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { fail, requireAuth, type AuthDeps } from '../auth.ts'
import { parseBody } from '../body.ts'

export type TokensRouteDeps = { db: Db; now: () => number; authDeps: AuthDeps }

function serializeToken(token: ApiToken) {
  return {
    id: token.id,
    name: token.name,
    prefix: token.prefix,
    scope: token.scope,
    createdAt: iso(token.createdAt),
    lastUsedAt: token.lastUsedAt === null ? null : iso(token.lastUsedAt),
    expiresAt: token.expiresAt === null ? null : iso(token.expiresAt),
    revokedAt: token.revokedAt === null ? null : iso(token.revokedAt),
  }
}

/** Personal API tokens (M6) for scripts / CLI access via `Authorization: Bearer mxp_…`. */
export function registerTokenRoutes(app: FastifyInstance, deps: TokensRouteDeps): void {
  const { db, now } = deps

  const authUser = (req: FastifyRequest, reply: FastifyReply) => {
    const auth = requireAuth(req, reply, deps.authDeps)
    return auth ? auth.user : null
  }

  app.get(`${API_PREFIX}/tokens`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    return reply.send({
      ok: true,
      data: { tokens: listApiTokens(db, user.id).map(serializeToken) },
    })
  })

  app.post(`${API_PREFIX}/tokens`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const parsed = parseBody(createApiTokenRequestSchema, req.body ?? {})
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const plainToken = newApiToken()
    const ts = now()
    const expiresAt =
      parsed.data.expiresInDays === undefined
        ? null
        : ts + parsed.data.expiresInDays * 24 * 60 * 60 * 1000
    const token = createApiToken(db, {
      id: newId('tok'),
      userId: user.id,
      name: parsed.data.name,
      prefix: plainToken.slice(0, 12),
      tokenHash: hashToken(plainToken),
      scope: parsed.data.scope ?? 'full',
      expiresAt,
      now: ts,
    })
    return reply.code(201).send({
      ok: true,
      data: { token: serializeToken(token), plainToken },
    })
  })

  app.delete(`${API_PREFIX}/tokens/:id`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const id = (req.params as { id?: string }).id ?? ''
    if (!revokeApiToken(db, id, user.id, now())) {
      return fail(reply, 404, ERROR_CODES.notFound, 'Token not found.')
    }
    return reply.send({ ok: true, data: { revoked: true as const } })
  })
}
