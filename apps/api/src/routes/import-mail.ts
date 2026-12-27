import { existsSync, readFileSync, unlinkSync } from 'node:fs'
import {
  API_PREFIX,
  ERROR_CODES,
  importMailRequestSchema,
} from '@mailx/contract'
import {
  deleteUpload,
  findAccountForUser,
  getUploadForUser,
  listFolders,
} from '@mailx/db'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { fail, requireAuth, type AuthDeps } from '../auth.ts'
import { parseBody } from '../body.ts'
import { parseMailArchive } from '../mail/mbox.ts'
import type { SyncEngine } from '../mail/sync.ts'
import { credentialsFromAccount, type MailGateway } from '../mail/types.ts'

export type ImportMailRouteDeps = {
  db: Parameters<typeof findAccountForUser>[0]
  gateway: MailGateway
  engine?: SyncEngine
  authDeps: AuthDeps
}

export function registerImportMailRoutes(app: FastifyInstance, deps: ImportMailRouteDeps): void {
  const { db, gateway } = deps
  const authUser = (req: FastifyRequest, reply: FastifyReply) => {
    const auth = requireAuth(req, reply, deps.authDeps)
    return auth ? auth.user : null
  }

  app.post(`${API_PREFIX}/import/mail`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const parsed = parseBody(importMailRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid import request.', parsed.details)
    }
    const account = findAccountForUser(db, parsed.data.accountId, user.id)
    if (!account) return fail(reply, 404, ERROR_CODES.notFound, 'Account not found.')
    const upload = getUploadForUser(db, parsed.data.uploadId, user.id)
    if (!upload || !existsSync(upload.storedPath)) {
      return fail(reply, 400, ERROR_CODES.validation, 'The import file is missing or expired.')
    }
    const folders = listFolders(db, account.id)
    const folder =
      (parsed.data.folderId ? folders.find((item) => item.id === parsed.data.folderId) : undefined) ??
      folders.find((item) => item.role === 'inbox') ??
      folders.find((item) => item.path.toLowerCase() === 'inbox')
    if (!folder) {
      return fail(reply, 400, ERROR_CODES.validation, 'No destination folder exists for that account.')
    }
    if (folder.role === 'trash' || folder.role === 'drafts' || folder.role === 'snooze') {
      return fail(reply, 400, ERROR_CODES.validation, 'Choose INBOX or another normal folder.')
    }
    const rawContent = readFileSync(upload.storedPath)
    const parsedArchive = parseMailArchive(rawContent, upload.filename, 500)
    const creds = credentialsFromAccount(account)
    let imported = 0
    let failed = parsedArchive.skipped
    const errors: string[] = []
    for (const [index, raw] of parsedArchive.messages.entries()) {
      try {
        await gateway.appendMessage(creds, folder.path, raw, [])
        imported += 1
      } catch (err) {
        failed += 1
        if (errors.length < 10) {
          errors.push(`Message ${index + 1}: ${err instanceof Error ? err.message : 'append failed'}`)
        }
      }
    }
    try {
      unlinkSync(upload.storedPath)
    } catch {
      // ignore
    }
    deleteUpload(db, upload.id, user.id)
    if (imported > 0 && deps.engine) {
      void deps.engine.syncAccount(account.id).catch(() => undefined)
    }
    return reply.send({
      ok: true,
      data: { imported, failed, folderId: folder.id, errors },
    })
  })
}
