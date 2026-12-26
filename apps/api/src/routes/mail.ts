import {
  API_PREFIX,
  ERROR_CODES,
  connectAccountRequestSchema,
  readMessageRequestSchema,
} from '@mailx/contract'
import {
  displayNameFromEmail,
  isValidEmail,
  newId,
  normalizeEmail,
  snippetOf,
  ZOHO_MAIL,
} from '@mailx/core'
import {
  countMessages,
  createAccount,
  findAccountByEmailForUser,
  findAccountForUser,
  getAccount,
  getAttachmentForUser,
  getFolderById,
  getFolderForUser,
  getMessageForUser,
  listAccountsForUser,
  listAttachmentsForMessage,
  listFolders,
  listMessages,
  replaceAttachments,
  updateAccountCredentials,
  updateMessageBody,
  updateMessageSeen,
  type Db,
  type Folder,
  type MailAccount,
  type Message,
} from '@mailx/db'
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { fail, requireAuth, type AuthDeps } from '../auth.ts'
import { parseBody } from '../body.ts'
import type { ApiConfig } from '../config.ts'
import {
  serializeAccount,
  serializeFolder,
  serializeMessageDetail,
  serializeMessageSummary,
} from '../serialize-mail.ts'
import type { SyncEngine } from '../mail/sync.ts'
import { credentialsFromAccount, type MailGateway } from '../mail/types.ts'

export type MailRouteDeps = {
  db: Db
  config: ApiConfig
  now: () => number
  gateway: MailGateway
  engine?: SyncEngine
  authDeps: AuthDeps
}

type IdParam = { accountId?: string; folderId?: string; id?: string }

function fileNameDisposition(filename: string): string {
  const fallback = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`
}

export function registerMailRoutes(app: FastifyInstance, deps: MailRouteDeps): void {
  const { db, config, now, gateway } = deps

  const authUser = (req: FastifyRequest, reply: FastifyReply) => {
    const auth = requireAuth(req, reply, deps.authDeps)
    return auth ? auth.user : null
  }

  // ── Accounts ───────────────────────────────────────────────────────────────
  app.get(`${API_PREFIX}/accounts`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    return reply.send({
      ok: true,
      data: { accounts: listAccountsForUser(db, user.id).map(serializeAccount) },
    })
  })

  app.post(`${API_PREFIX}/accounts`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const parsed = parseBody(connectAccountRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const email = normalizeEmail(parsed.data.email)
    if (!isValidEmail(email)) {
      return fail(reply, 400, ERROR_CODES.validation, 'Enter a valid Zoho email address.', {
        issues: [{ path: 'email', message: 'Enter a valid email address.' }],
      })
    }
    const password = parsed.data.password
    if (password.length > 200) {
      return fail(reply, 400, ERROR_CODES.validation, 'That password is too long.')
    }
    const existing = findAccountByEmailForUser(db, user.id, email)
    const displayName = parsed.data.displayName?.trim() || existing?.displayName || displayNameFromEmail(email)

    try {
      await gateway.verifyLogin({
        email,
        imapHost: ZOHO_MAIL.imapHost,
        imapPort: ZOHO_MAIL.imapPort,
        imapSecure: ZOHO_MAIL.imapSecure,
        username: email,
        password,
      })
    } catch {
      return fail(
        reply,
        400,
        ERROR_CODES.validation,
        'Could not sign in to Zoho Mail over IMAP. Check the email and the Zoho app-specific password.',
      )
    }

    const ts = now()
    let accountId: string
    if (existing) {
      accountId = existing.id
      updateAccountCredentials(db, accountId, {
        displayName,
        imapHost: ZOHO_MAIL.imapHost,
        imapPort: ZOHO_MAIL.imapPort,
        imapSecure: ZOHO_MAIL.imapSecure,
        smtpHost: ZOHO_MAIL.smtpHost,
        smtpPort: ZOHO_MAIL.smtpPort,
        smtpSecure: ZOHO_MAIL.smtpSecure,
        username: email,
        password,
        now: ts,
      })
    } else {
      const created = createAccount(db, {
        id: newId('acc'),
        userId: user.id,
        email,
        displayName,
        imapHost: ZOHO_MAIL.imapHost,
        imapPort: ZOHO_MAIL.imapPort,
        imapSecure: ZOHO_MAIL.imapSecure,
        smtpHost: ZOHO_MAIL.smtpHost,
        smtpPort: ZOHO_MAIL.smtpPort,
        smtpSecure: ZOHO_MAIL.smtpSecure,
        username: email,
        password,
        now: ts,
      })
      accountId = created.id
    }

    const account = getAccount(db, accountId) as MailAccount
    void deps.engine?.syncAccount(accountId)
    return reply.code(201).send({ ok: true, data: { account: serializeAccount(account) } })
  })

  app.post(`${API_PREFIX}/accounts/:accountId/sync`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const { accountId } = req.params as IdParam
    const account = accountId ? findAccountForUser(db, accountId, user.id) : undefined
    if (!account) return fail(reply, 404, ERROR_CODES.notFound, 'Mail account not found.')
    if (!deps.engine) {
      return reply.send({ ok: true, data: { started: false, syncing: false } })
    }
    const alreadySyncing = deps.engine.isSyncing(account.id)
    void deps.engine.syncAccount(account.id)
    return reply.send({ ok: true, data: { started: !alreadySyncing, syncing: true } })
  })

  // ── Folders + messages ─────────────────────────────────────────────────────
  app.get(`${API_PREFIX}/accounts/:accountId/folders`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const { accountId } = req.params as IdParam
    const account = accountId ? findAccountForUser(db, accountId, user.id) : undefined
    if (!account) return fail(reply, 404, ERROR_CODES.notFound, 'Mail account not found.')
    return reply.send({
      ok: true,
      data: { folders: listFolders(db, account.id).map(serializeFolder) },
    })
  })

  app.get(`${API_PREFIX}/folders/:folderId/messages`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const { folderId } = req.params as IdParam
    const folder = folderId ? getFolderForUser(db, folderId, user.id) : undefined
    if (!folder) return fail(reply, 404, ERROR_CODES.notFound, 'Folder not found.')
    const query = req.query as { limit?: string; before?: string } | undefined
    const limitRaw = Number.parseInt(query?.limit ?? '', 10)
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 200) : 50
    const beforeRaw = Number.parseInt(query?.before ?? '', 10)
    const beforeDateMs = Number.isFinite(beforeRaw) && beforeRaw > 0 ? beforeRaw : undefined
    const items = listMessages(db, { folderId: folder.id, limit, beforeDateMs })
    const total = folder.totalCount > 0 ? folder.totalCount : countMessages(db, folder.id)
    return reply.send({
      ok: true,
      data: { items: items.map(serializeMessageSummary), total },
    })
  })

  /** Fetch the body from IMAP on first open, cache it, return the detail row. */
  async function loadMessageDetail(
    message: Message,
    account: MailAccount,
    folder: Folder,
  ): Promise<Message | null> {
    if (message.fetchedBodyAt !== null) return message
    const body = await gateway.fetchBody(credentialsFromAccount(account), folder.path, message.uid)
    if (!body) return null
    const ts = now()
    const stamped = body.attachments.map((att) => {
      const id = newId('att')
      const dir = join(config.dataDir, 'attachments', message.id)
      mkdirSync(dir, { recursive: true })
      const storedPath = join(dir, `${id}.bin`)
      writeFileSync(storedPath, att.content)
      return {
        id,
        filename: att.filename,
        contentType: att.contentType,
        sizeBytes: att.sizeBytes,
        contentId: att.contentId,
        partId: att.partId,
        storedPath,
      }
    })
    replaceAttachments(db, message.id, stamped)
    const updated = updateMessageBody(db, message.id, {
      bodyText: body.text,
      bodyHtml: body.html,
      snippet: snippetOf(body.snippetSource || message.subject, 180),
      hasAttachments: stamped.length > 0,
      fetchedAt: ts,
    })
    return updated ?? message
  }

  app.get(`${API_PREFIX}/messages/:id`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const { id } = req.params as IdParam
    const message = id ? getMessageForUser(db, id, user.id) : undefined
    if (!message) return fail(reply, 404, ERROR_CODES.notFound, 'Message not found.')
    const account = getAccount(db, message.accountId)
    const folder = getFolderById(db, message.folderId)
    if (!account || !folder) return fail(reply, 404, ERROR_CODES.notFound, 'Message not found.')

    let resolved = message
    if (message.fetchedBodyAt === null) {
      try {
        const fetched = await loadMessageDetail(message, account, folder)
        if (!fetched) {
          return fail(reply, 404, ERROR_CODES.notFound, 'This message no longer exists on Zoho Mail.')
        }
        resolved = fetched
      } catch {
        return fail(
          reply,
          502,
          ERROR_CODES.upstreamError,
          'Could not fetch this message from Zoho Mail. Try again in a moment.',
        )
      }
    }
    const attachments = listAttachmentsForMessage(db, resolved.id)
    return reply.send({
      ok: true,
      data: { message: serializeMessageDetail(resolved, attachments) },
    })
  })

  app.post(`${API_PREFIX}/messages/:id/read`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const { id } = req.params as IdParam
    const message = id ? getMessageForUser(db, id, user.id) : undefined
    if (!message) return fail(reply, 404, ERROR_CODES.notFound, 'Message not found.')
    const parsed = parseBody(readMessageRequestSchema, req.body ?? {})
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const read = parsed.data.read ?? true
    const account = getAccount(db, message.accountId)
    const folder = getFolderById(db, message.folderId)
    if (!account || !folder) return fail(reply, 404, ERROR_CODES.notFound, 'Message not found.')

    if (message.seen !== read) {
      try {
        await gateway.setSeen(credentialsFromAccount(account), folder.path, message.uid, read)
      } catch {
        return fail(
          reply,
          502,
          ERROR_CODES.upstreamError,
          'Could not update the message on Zoho Mail. Try again in a moment.',
        )
      }
      updateMessageSeen(db, message.id, read, now())
    }
    const updated = getMessageForUser(db, message.id, user.id) as Message
    const attachments = listAttachmentsForMessage(db, updated.id)
    return reply.send({
      ok: true,
      data: { message: serializeMessageDetail(updated, attachments) },
    })
  })

  // ── Attachments ────────────────────────────────────────────────────────────
  app.get(`${API_PREFIX}/attachments/:id`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const { id } = req.params as IdParam
    const found = id ? getAttachmentForUser(db, id, user.id) : undefined
    if (!found) return fail(reply, 404, ERROR_CODES.notFound, 'Attachment not found.')
    const { attachment } = found
    if (!attachment.storedPath || !existsSync(attachment.storedPath)) {
      return fail(reply, 404, ERROR_CODES.notFound, 'Attachment not found.')
    }
    reply
      .header('Content-Type', attachment.contentType || 'application/octet-stream')
      .header('Content-Disposition', fileNameDisposition(attachment.filename))
      .header('X-Content-Type-Options', 'nosniff')
      .header('Content-Security-Policy', "sandbox; default-src 'none'")
      .header('Cache-Control', 'private, max-age=3600')
    return reply.send(createReadStream(attachment.storedPath))
  })
}
