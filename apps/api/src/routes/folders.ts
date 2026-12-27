import { API_PREFIX, ERROR_CODES, createFolderRequestSchema } from '@mailx/contract'
import { findAccountForUser, listFolders } from '@mailx/db'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { fail, requireAuth, type AuthDeps } from '../auth.ts'
import { parseBody } from '../body.ts'
import type { SyncEngine } from '../mail/sync.ts'
import { credentialsFromAccount, type MailGateway } from '../mail/types.ts'

export type FolderRouteDeps = {
  db: Parameters<typeof findAccountForUser>[0]
  now: () => number
  gateway: MailGateway
  engine?: SyncEngine
  authDeps: AuthDeps
}

export function registerFolderRoutes(app: FastifyInstance, deps: FolderRouteDeps): void {
  const { db, gateway } = deps
  const authUser = (req: FastifyRequest, reply: FastifyReply) => {
    const auth = requireAuth(req, reply, deps.authDeps)
    return auth ? auth.user : null
  }

  app.post(`${API_PREFIX}/folders`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const parsed = parseBody(createFolderRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid folder name.', parsed.details)
    }
    const account = findAccountForUser(db, parsed.data.accountId, user.id)
    if (!account) return fail(reply, 404, ERROR_CODES.notFound, 'Account not found.')
    const name = parsed.data.name.trim()
    const existing = listFolders(db, account.id).find(
      (folder) =>
        folder.name.toLowerCase() === name.toLowerCase() ||
        folder.path.toLowerCase() === name.toLowerCase(),
    )
    if (existing) {
      return fail(reply, 409, ERROR_CODES.conflict, 'A folder with that name already exists.')
    }
    if (!gateway.createFolder) {
      return fail(reply, 502, ERROR_CODES.upstreamError, 'Folder creation is not available.')
    }
    try {
      await gateway.createFolder(credentialsFromAccount(account), name)
    } catch {
      return fail(
        reply,
        502,
        ERROR_CODES.upstreamError,
        'Zoho Mail could not create that folder. Try a different name.',
      )
    }
    if (deps.engine) {
      try {
        await deps.engine.syncAccount(account.id)
      } catch {
        // The folder exists remotely; the next sync will pick it up.
      }
    }
    const created = listFolders(db, account.id).find(
      (folder) => folder.name.toLowerCase() === name.toLowerCase(),
    )
    return reply.status(201).send({
      ok: true,
      data: { created: true as const, folderId: created?.id ?? null },
    })
  })
}
