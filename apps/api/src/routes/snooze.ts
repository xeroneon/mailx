import { API_PREFIX, ERROR_CODES, snoozeMessageRequestSchema } from '@mailx/contract'
import { newId } from '@mailx/core'
import {
  createSnooze,
  deleteMessageLocal,
  getAccount,
  getFolderById,
  getMessageForUser,
  listActiveSnoozesForUser,
  listFolders,
  markSnoozeReturned,
  type Db,
} from '@mailx/db'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { fail, requireAuth, type AuthDeps } from '../auth.ts'
import { parseBody } from '../body.ts'
import type { SyncEngine } from '../mail/sync.ts'
import { credentialsFromAccount, type MailGateway } from '../mail/types.ts'
import { iso } from '../serialize-util.ts'

function normRfc(value: string | null | undefined): string | null {
  if (!value) return null
  const angle = /<([^<>]+)>/.exec(value)
  const inner = (angle?.[1] ?? value).trim().toLowerCase()
  return inner || null
}

export type SnoozeRouteDeps = {
  db: Db
  now: () => number
  gateway: MailGateway
  engine?: SyncEngine
  authDeps: AuthDeps
}

/** Snooze a message into the mailbox's Snoozed folder; SnoozeEngine restores it later. */
export function registerSnoozeRoutes(app: FastifyInstance, deps: SnoozeRouteDeps): void {
  const { db, now, gateway } = deps

  const authUser = (req: FastifyRequest, reply: FastifyReply) => {
    const auth = requireAuth(req, reply, deps.authDeps)
    return auth ? auth.user : null
  }

  app.get(`${API_PREFIX}/snoozes`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    return reply.send({
      ok: true,
      data: {
        snoozes: listActiveSnoozesForUser(db, user.id).map((job) => ({
          id: job.id,
          rfcMessageId: job.rfcMessageId,
          returnPath: job.returnPath,
          subject: job.subject,
          snoozeUntil: iso(job.snoozeUntil),
          attempts: job.attempts,
          lastError: job.lastError,
          failed: job.failedAt !== null,
        })),
      },
    })
  })

  app.post(`${API_PREFIX}/messages/:id/snooze`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const id = (req.params as { id?: string }).id ?? ''
    const parsed = parseBody(snoozeMessageRequestSchema, req.body ?? {})
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const message = getMessageForUser(db, id, user.id)
    if (!message) return fail(reply, 404, ERROR_CODES.notFound, 'Message not found.')
    const account = getAccount(db, message.accountId)
    if (!account) return fail(reply, 404, ERROR_CODES.notFound, 'Account not found.')
    const source = getFolderById(db, message.folderId)
    if (!source) return fail(reply, 404, ERROR_CODES.notFound, 'Folder not found.')
    if (source.role === 'snooze') {
      return fail(reply, 400, ERROR_CODES.validation, 'This message is already snoozed.')
    }
    if (!message.messageId) {
      return fail(reply, 400, ERROR_CODES.validation, 'Message has no Message-ID to track for snooze.')
    }
    const folders = listFolders(db, account.id)
    const snoozeFolder =
      folders.find((folder) => folder.role === 'snooze') ??
      folders.find((folder) => /^snoozed?$/i.test(folder.name) || /^snoozed?$/i.test(folder.path))
    if (!snoozeFolder) {
      return fail(
        reply,
        400,
        ERROR_CODES.validation,
        'This mailbox has no Snoozed folder, so snoozing is unavailable.',
      )
    }
    const ts = now()
    let snoozeUntil: number
    if (parsed.data.until !== undefined) {
      const untilMs = Date.parse(parsed.data.until)
      if (!Number.isFinite(untilMs)) {
        return fail(reply, 400, ERROR_CODES.validation, 'Enter a valid snooze date and time.')
      }
      if (untilMs <= ts + 1000) {
        return fail(reply, 400, ERROR_CODES.validation, 'Snooze time must be in the future.')
      }
      if (untilMs > ts + 366 * 24 * 60 * 60 * 1000) {
        return fail(reply, 400, ERROR_CODES.validation, 'Snooze time is too far in the future (max 1 year).')
      }
      snoozeUntil = untilMs
    } else {
      snoozeUntil = ts + (parsed.data.minutes ?? 1) * 60_000
    }
    try {
      await gateway.moveMessage(
        credentialsFromAccount(account),
        source.path,
        message.uid,
        snoozeFolder.path,
      )
    } catch {
      return fail(reply, 502, ERROR_CODES.upstreamError, 'Could not move the message to Snoozed.')
    }
    deleteMessageLocal(db, message.id)
    createSnooze(db, {
      id: newId('snz'),
      userId: user.id,
      accountId: account.id,
      messageId: message.id,
      rfcMessageId: message.messageId,
      returnPath: source.path,
      subject: message.subject,
      snoozeUntil,
      now: ts,
    })
    if (deps.engine) void deps.engine.syncAccount(account.id).catch(() => undefined)
    return reply.send({ ok: true, data: { snoozed: true as const, snoozeUntil: iso(snoozeUntil) } })
  })

  // M9: "Return now" — move a message currently in the Snoozed folder back to
  // its original folder (or INBOX) and cancel its snooze job immediately.
  app.post(`${API_PREFIX}/messages/:id/unsnooze`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const id = (req.params as { id?: string }).id ?? ''
    const message = getMessageForUser(db, id, user.id)
    if (!message) return fail(reply, 404, ERROR_CODES.notFound, 'Message not found.')
    const account = getAccount(db, message.accountId)
    const source = getFolderById(db, message.folderId)
    if (!account || !source) return fail(reply, 404, ERROR_CODES.notFound, 'Message not found.')
    if (source.role !== 'snooze') {
      return fail(reply, 400, ERROR_CODES.validation, 'Message is not in the Snoozed folder.')
    }
    const rfc = normRfc(message.messageId)
    if (!rfc) {
      return fail(reply, 400, ERROR_CODES.validation, 'Message has no Message-ID to match its snooze.')
    }
    const jobs = listActiveSnoozesForUser(db, user.id)
      .filter(
        (job) =>
          job.accountId === account.id &&
          normRfc(job.rfcMessageId) === rfc,
      )
      .sort((a, b) => b.createdAt - a.createdAt)
    const job = jobs[0]
    const folders = listFolders(db, account.id)
    const target =
      (job ? folders.find((folder) => folder.path === job.returnPath) : undefined) ??
      folders.find((folder) => folder.role === 'inbox') ??
      folders.find((folder) => folder.path.toLowerCase() === 'inbox')
    if (!target) {
      return fail(reply, 400, ERROR_CODES.validation, 'No return folder exists on this account.')
    }
    try {
      await gateway.moveMessage(
        credentialsFromAccount(account),
        source.path,
        message.uid,
        target.path,
      )
    } catch {
      return fail(reply, 502, ERROR_CODES.upstreamError, 'Could not return the message from Snoozed.')
    }
    if (job) markSnoozeReturned(db, job.id, now())
    deleteMessageLocal(db, message.id)
    if (deps.engine) void deps.engine.syncAccount(account.id).catch(() => undefined)
    return reply.send({
      ok: true,
      data: { returned: true as const, folderId: target.id },
    })
  })
}
