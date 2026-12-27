import { API_PREFIX, ERROR_CODES } from '@mailx/contract'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { fail, requireAuth, type AuthDeps } from '../auth.ts'
import type { ScheduledSendService } from '../mail/scheduled.ts'
import { iso } from '../serialize-util.ts'

export type ScheduledRouteDeps = {
  scheduled: ScheduledSendService
  now: () => number
  authDeps: AuthDeps
}

export function registerScheduledSendRoutes(
  app: FastifyInstance,
  deps: ScheduledRouteDeps,
): void {
  const authUser = (req: FastifyRequest, reply: FastifyReply) => {
    const auth = requireAuth(req, reply, deps.authDeps)
    return auth ? auth.user : null
  }

  app.get(`${API_PREFIX}/scheduled-sends`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    return reply.send({
      ok: true,
      data: {
        sends: deps.scheduled.listForUser(user.id).map((send) => ({
          id: send.id,
          accountId: send.accountId,
          subject: send.subject,
          recipients: send.recipients,
          scheduledFor: iso(send.scheduledFor),
          status: send.status,
          attempts: send.attempts,
          lastError: send.lastError,
          createdAt: iso(send.createdAt),
        })),
      },
    })
  })

  app.delete(`${API_PREFIX}/scheduled-sends/:id`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const id = (req.params as { id?: string }).id ?? ''
    const existing = deps.scheduled.getForUser(user.id, id)
    if (!existing) return fail(reply, 404, ERROR_CODES.notFound, 'Scheduled send not found.')
    if (deps.scheduled.cancel(user.id, id)) {
      return reply.send({ ok: true, data: { cancelled: true as const } })
    }
    return fail(reply, 409, ERROR_CODES.conflict, 'This scheduled send is no longer pending.')
  })

  app.post(`${API_PREFIX}/scheduled-sends/:id/retry`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const id = (req.params as { id?: string }).id ?? ''
    if (!deps.scheduled.retryFailed(user.id, id)) {
      return fail(reply, 404, ERROR_CODES.notFound, 'No failed scheduled send with that id.')
    }
    return reply.send({
      ok: true,
      data: { scheduled: true as const, scheduledFor: iso(deps.now() + 1000) },
    })
  })
}
