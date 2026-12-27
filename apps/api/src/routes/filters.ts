import {
  API_PREFIX,
  ERROR_CODES,
  createFilterRequestSchema,
  updateFilterRequestSchema,
} from '@mailx/contract'
import {
  createFilter,
  deleteFilter,
  getFilterForUser,
  listFiltersForUser,
  listFolders,
  updateFilter,
  type Db,
  type MailFilter,
} from '@mailx/db'
import { newId } from '@mailx/core'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { fail, requireAuth, type AuthDeps } from '../auth.ts'
import { parseBody } from '../body.ts'
import { iso } from '../serialize-util.ts'

export type FilterRouteDeps = {
  db: Db
  now: () => number
  authDeps: AuthDeps
}

function serializeFilter(filter: MailFilter) {
  return {
    id: filter.id,
    accountId: filter.accountId,
    name: filter.name,
    fromContains: filter.fromContains,
    subjectContains: filter.subjectContains,
    actionMoveToPath: filter.actionMoveToPath,
    actionMarkRead: filter.actionMarkRead,
    actionStar: filter.actionStar,
    actionTrash: filter.actionTrash,
    enabled: filter.enabled,
    sortOrder: filter.sortOrder,
    createdAt: iso(filter.createdAt),
    updatedAt: iso(filter.updatedAt),
  }
}

function filterProblem(filter: {
  fromContains: string
  subjectContains: string
  actionMoveToPath: string | null
  actionMarkRead: boolean
  actionStar: boolean
  actionTrash: boolean
}): string | null {
  if (!filter.fromContains.trim() && !filter.subjectContains.trim()) {
    return 'Add a sender or subject match.'
  }
  const hasAction =
    Boolean(filter.actionMoveToPath?.trim()) ||
    filter.actionMarkRead ||
    filter.actionStar ||
    filter.actionTrash
  if (!hasAction) return 'Choose at least one action.'
  if (filter.actionTrash && filter.actionMoveToPath?.trim()) {
    return 'Choose either move to folder or move to Trash, not both.'
  }
  return null
}

export function registerFilterRoutes(app: FastifyInstance, deps: FilterRouteDeps): void {
  const { db, now } = deps
  const authUser = (req: FastifyRequest, reply: FastifyReply) => {
    const auth = requireAuth(req, reply, deps.authDeps)
    return auth ? auth.user : null
  }

  app.get(`${API_PREFIX}/filters`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    return reply.send({
      ok: true,
      data: { filters: listFiltersForUser(db, user.id).map(serializeFilter) },
    })
  })

  app.post(`${API_PREFIX}/filters`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const parsed = parseBody(createFilterRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const body = parsed.data
    const fromContains = body.fromContains?.trim() ?? ''
    const subjectContains = body.subjectContains?.trim() ?? ''
    const actionMoveToPath = body.actionMoveToPath?.trim() || null
    const actionTrash = body.actionTrash ?? false
    const actionMarkRead = body.actionMarkRead ?? false
    const actionStar = body.actionStar ?? false
    const problem = filterProblem({
      fromContains,
      subjectContains,
      actionMoveToPath,
      actionTrash,
      actionMarkRead,
      actionStar,
    })
    if (problem) return fail(reply, 400, ERROR_CODES.validation, problem)
    const name =
      body.name?.trim() ||
      [fromContains && `from "${fromContains}"`, subjectContains && `subject "${subjectContains}"`]
        .filter(Boolean)
        .join(' + ') ||
      'Filter'
    const accountId = body.accountId ?? null
    if (accountId && listFolders(db, accountId).length === 0) {
      // Confirm the account belongs to this user even if it has no folders yet.
      const owned = db
        .prepare('SELECT 1 AS ok FROM accounts WHERE id = ? AND user_id = ?')
        .get(accountId, user.id)
      if (!owned) return fail(reply, 404, ERROR_CODES.notFound, 'Account not found.')
    }
    if (actionMoveToPath && accountId) {
      const exists = listFolders(db, accountId).some(
        (folder) => folder.path.toLowerCase() === actionMoveToPath.toLowerCase(),
      )
      if (!exists) {
        return fail(reply, 400, ERROR_CODES.validation, 'Move-to folder does not exist on that account.')
      }
    }
    const filter = createFilter(db, {
      id: newId('flt'),
      userId: user.id,
      accountId,
      name,
      fromContains,
      subjectContains,
      actionMoveToPath,
      actionMarkRead,
      actionStar,
      actionTrash,
      enabled: body.enabled ?? true,
      sortOrder: body.sortOrder ?? 0,
      now: now(),
    })
    return reply.code(201).send({ ok: true, data: { filter: serializeFilter(filter) } })
  })

  app.patch(`${API_PREFIX}/filters/:id`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const id = (req.params as { id?: string }).id ?? ''
    const existing = getFilterForUser(db, id, user.id)
    if (!existing) return fail(reply, 404, ERROR_CODES.notFound, 'Filter not found.')
    const parsed = parseBody(updateFilterRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const body = parsed.data
    const next = {
      fromContains: (body.fromContains ?? existing.fromContains).trim(),
      subjectContains: (body.subjectContains ?? existing.subjectContains).trim(),
      actionMoveToPath:
        body.actionMoveToPath !== undefined
          ? body.actionMoveToPath?.trim() || null
          : existing.actionMoveToPath,
      actionMarkRead: body.actionMarkRead ?? existing.actionMarkRead,
      actionStar: body.actionStar ?? existing.actionStar,
      actionTrash: body.actionTrash ?? existing.actionTrash,
    }
    const problem = filterProblem(next)
    if (problem) return fail(reply, 400, ERROR_CODES.validation, problem)
    if (next.actionMoveToPath && existing.accountId) {
      const exists = listFolders(db, existing.accountId).some(
        (folder) => folder.path.toLowerCase() === next.actionMoveToPath!.toLowerCase(),
      )
      if (!exists) {
        return fail(reply, 400, ERROR_CODES.validation, 'Move-to folder does not exist on that account.')
      }
    }
    const updated = updateFilter(db, {
      id,
      userId: user.id,
      ...next,
      name: body.name,
      enabled: body.enabled,
      sortOrder: body.sortOrder,
      now: now(),
    })
    return reply.send({ ok: true, data: { filter: serializeFilter(updated as MailFilter) } })
  })

  app.delete(`${API_PREFIX}/filters/:id`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const id = (req.params as { id?: string }).id ?? ''
    if (!deleteFilter(db, id, user.id)) {
      return fail(reply, 404, ERROR_CODES.notFound, 'Filter not found.')
    }
    return reply.send({ ok: true, data: { deleted: true as const } })
  })
}
