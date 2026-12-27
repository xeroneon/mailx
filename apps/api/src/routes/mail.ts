import {
  API_PREFIX,
  ERROR_CODES,
  connectAccountRequestSchema,
  bulkMessagesRequestSchema,
  moveMessageRequestSchema,
  readMessageRequestSchema,
  saveDraftRequestSchema,
  sendMessageRequestSchema,
  updateFlagsRequestSchema,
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
  countSearchMessagesForUser,
  createAccount,
  deleteDraftsByMessageId,
  deleteMessageLocal,
  deleteUpload,
  findAccountByEmailForUser,
  findAccountForUser,
  getAccount,
  getAttachmentForUser,
  getFolderById,
  getFolderForUser,
  getMessageForUser,
  getUploadForUser,
  listAccountsForUser,
  listAttachmentsForMessage,
  listFolders,
  listMessages,
  listMessagesForAccount,
  messageCursorOf,
  parseMessageCursor,
  replaceAttachments,
  setAttachmentCache,
  searchMessagesForUser,
  updateAccountCredentials,
  updateMessageBody,
  updateMessageFlags,
  updateMessageSeen,
  type Db,
  type Folder,
  type MailAccount,
  type Message,
  type MessageSearchFilters,
} from '@mailx/db'
import { createReadStream, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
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
import {
  extractAttachmentText,
  indexAttachmentsForMessage,
  pruneAttachmentCache,
} from '../mail/attachment-cache.ts'
import { htmlToText, sanitizeMailHtml } from '../mail/html.ts'
import type { ScheduledSendService } from '../mail/scheduled.ts'
import { indexAttachmentText } from '@mailx/db'
import { credentialsFromAccount, type MailGateway } from '../mail/types.ts'
import {
  buildRawMessage,
  messageIdFor,
  parseRecipients,
  sendRawViaSmtp,
  type RawMailer,
} from '../mail/send.ts'

export type MailRouteDeps = {
  db: Db
  config: ApiConfig
  now: () => number
  gateway: MailGateway
  engine?: SyncEngine
  sendRaw?: RawMailer
  scheduled: ScheduledSendService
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

  const MAX_OUTGOING_TOTAL_BYTES = 20 * 1024 * 1024

  /** Resolve user-owned staged uploads into raw MIME attachment inputs. */
  function resolveOutgoingAttachments(
    items: Array<{ uploadId: string; contentId?: string }> | undefined,
    userId: string,
  ):
    | { ok: true; attachments: import('../mail/send.ts').RawAttachmentInput[] }
    | { ok: false; message: string } {
    if (!items?.length) return { ok: true, attachments: [] }
    const attachments: import('../mail/send.ts').RawAttachmentInput[] = []
    let total = 0
    for (const item of items) {
      const upload = getUploadForUser(db, item.uploadId, userId)
      if (!upload || !existsSync(upload.storedPath)) {
        return {
          ok: false,
          message: 'One of the attachments is missing or expired. Re-attach it and try again.',
        }
      }
      total += upload.sizeBytes
      if (total > MAX_OUTGOING_TOTAL_BYTES) {
        return { ok: false, message: 'Attachments total more than 20 MB.' }
      }
      attachments.push({
        filename: upload.filename,
        contentType: upload.contentType,
        content: readFileSync(upload.storedPath),
        contentId: item.contentId?.trim() || null,
      })
    }
    return { ok: true, attachments }
  }

  function discardUploads(uploadIds: string[] | undefined, userId: string): void {
    for (const uploadId of uploadIds ?? []) {
      const upload = getUploadForUser(db, uploadId, userId)
      if (!upload) continue
      try {
        unlinkSync(upload.storedPath)
      } catch {
        // Already gone.
      }
      deleteUpload(db, upload.id, userId)
    }
  }

  const normRfc = (value: string | null | undefined): string | null => {
    if (!value) return null
    const angle = /<([^<>]+)>/.exec(value)
    const inner = (angle?.[1] ?? value).trim().toLowerCase()
    return inner || null
  }

  /** Delete any Zoho Drafts copy (and local row) matching an RFC Message-ID. */
  const removeDraftByRfcId = async (
    account: MailAccount,
    rfcId: string,
  ): Promise<{ uids: number[]; localRemoved: number; path: string }> => {
    const creds = credentialsFromAccount(account)
    const localDrafts = listFolders(db, account.id).find((folder) => folder.role === 'drafts')
    const path = localDrafts?.path ?? 'Drafts'
    let remoteFolders: Awaited<ReturnType<MailGateway['listFolders']>> = []
    try {
      remoteFolders = await gateway.listFolders(creds)
    } catch {
      remoteFolders = []
    }
    const remote =
      remoteFolders.find((folder) => folder.path === path) ??
      remoteFolders.find((folder) => folder.specialUse?.toLowerCase() === '\\drafts')
    let uids: number[] = []
    if (remote?.uidNext && remote.uidNext > 1) {
      const envelopes = await gateway.fetchEnvelopes(
        creds,
        remote.path,
        Math.max(1, remote.uidNext - 50),
        remote.uidNext - 1,
      )
      const target = normRfc(rfcId)
      uids = envelopes.filter((envelope) => normRfc(envelope.messageId) === target).map((env) => env.uid)
    }
    if (uids.length > 0) await gateway.deleteMessages(creds, remote?.path ?? path, uids)
    const localRemoved = deleteDraftsByMessageId(db, account.id, rfcId)
    return { uids, localRemoved, path }
  }

  /** Move one message to another folder and index it again via sync. */
  const moveMessageTo = async (
    account: MailAccount,
    message: Message,
    source: Folder,
    destination: Folder,
  ): Promise<void> => {
    const creds = credentialsFromAccount(account)
    await gateway.moveMessage(creds, source.path, message.uid, destination.path)
    deleteMessageLocal(db, message.id)
    if (deps.engine) void deps.engine.syncAccount(account.id).catch(() => undefined)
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
        smtpHost: ZOHO_MAIL.smtpHost,
        smtpPort: ZOHO_MAIL.smtpPort,
        smtpSecure: ZOHO_MAIL.smtpSecure,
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
    const query = req.query as { limit?: string; before?: string; cursor?: string } | undefined
    const limitRaw = Number.parseInt(query?.limit ?? '', 10)
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 200) : 50
    const beforeRaw = Number.parseInt(query?.before ?? '', 10)
    const beforeDateMs = Number.isFinite(beforeRaw) && beforeRaw > 0 ? beforeRaw : undefined
    const beforeCursor = parseMessageCursor(query?.cursor)
    const items = listMessages(db, {
      folderId: folder.id,
      limit,
      beforeDateMs: beforeCursor ? undefined : beforeDateMs,
      beforeCursor,
    })
    const total = folder.totalCount > 0 ? folder.totalCount : countMessages(db, folder.id)
    const last = items[items.length - 1]
    const nextCursor = items.length === limit && last ? messageCursorOf(last) : null
    return reply.send({
      ok: true,
      data: { items: items.map(serializeMessageSummary), total, nextCursor },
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
        cachedAt: ts,
      }
    })
    replaceAttachments(db, message.id, stamped)
    indexAttachmentsForMessage(db, {
      messageId: message.id,
      userId: account.userId,
      attachments: body.attachments.map((att, index) => ({
        id: stamped[index]!.id,
        filename: att.filename,
        contentType: att.contentType,
        content: att.content,
      })),
      nowMs: ts,
    })
    pruneAttachmentCache({
      db,
      maxBytes: config.attachmentCacheMaxBytes,
      maxAgeMs: config.attachmentCacheTtlMs,
      nowMs: ts,
      attachmentsDir: join(config.dataDir, 'attachments'),
    })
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

  // ── Organization (M3): flags / move / archive / delete ─────────────────────
  app.patch(`${API_PREFIX}/messages/:id/flags`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const { id } = req.params as IdParam
    const message = id ? getMessageForUser(db, id, user.id) : undefined
    if (!message) return fail(reply, 404, ERROR_CODES.notFound, 'Message not found.')
    const parsed = parseBody(updateFlagsRequestSchema, req.body ?? {})
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const body = parsed.data
    const account = getAccount(db, message.accountId)
    const folder = getFolderById(db, message.folderId)
    if (!account || !folder) return fail(reply, 404, ERROR_CODES.notFound, 'Message not found.')
    const nextSeen = body.seen ?? message.seen
    const nextStarred = body.starred ?? message.starred
    const nextFlagged = body.flagged ?? message.flagged
    const creds = credentialsFromAccount(account)
    try {
      if (nextSeen !== message.seen) {
        await gateway.setSeen(creds, folder.path, message.uid, nextSeen)
      }
      if (nextStarred !== message.starred || nextFlagged !== message.flagged) {
        await gateway.setFlagged(creds, folder.path, message.uid, nextStarred || nextFlagged)
      }
    } catch (err) {
      req.log.warn({ err, messageId: message.id }, 'flag update against Zoho failed')
      return fail(
        reply,
        502,
        ERROR_CODES.upstreamError,
        'Could not update the message on Zoho Mail. Try again in a moment.',
      )
    }
    updateMessageFlags(
      db,
      message.id,
      { seen: nextSeen, starred: nextStarred, flagged: nextFlagged },
      now(),
    )
    const updated = getMessageForUser(db, message.id, user.id) as Message
    return reply.send({
      ok: true,
      data: { message: serializeMessageDetail(updated, listAttachmentsForMessage(db, updated.id)) },
    })
  })

  app.post(`${API_PREFIX}/messages/:id/move`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const { id } = req.params as IdParam
    const message = id ? getMessageForUser(db, id, user.id) : undefined
    if (!message) return fail(reply, 404, ERROR_CODES.notFound, 'Message not found.')
    const parsed = parseBody(moveMessageRequestSchema, req.body ?? {})
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const account = getAccount(db, message.accountId)
    const source = getFolderById(db, message.folderId)
    const destination = getFolderForUser(db, parsed.data.folderId, user.id)
    if (!account || !source) return fail(reply, 404, ERROR_CODES.notFound, 'Message not found.')
    if (!destination || destination.accountId !== account.id) {
      return fail(reply, 404, ERROR_CODES.notFound, 'Destination folder not found.')
    }
    if (destination.id === source.id) {
      return reply.send({ ok: true, data: { moved: true, folderId: destination.id } })
    }
    try {
      await moveMessageTo(account, message, source, destination)
    } catch (err) {
      req.log.warn({ err, messageId: message.id }, 'move against Zoho failed')
      return fail(reply, 502, ERROR_CODES.upstreamError, 'Could not move the message on Zoho Mail. Try again in a moment.')
    }
    return reply.send({ ok: true, data: { moved: true, folderId: destination.id } })
  })

  app.post(`${API_PREFIX}/messages/:id/archive`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const { id } = req.params as IdParam
    const message = id ? getMessageForUser(db, id, user.id) : undefined
    if (!message) return fail(reply, 404, ERROR_CODES.notFound, 'Message not found.')
    const account = getAccount(db, message.accountId)
    const source = getFolderById(db, message.folderId)
    const folders = account ? listFolders(db, account.id) : []
    const archive = folders.find((folder) => folder.role === 'archive') ?? folders.find((folder) => folder.path.toLowerCase() === 'archive')
    if (!account || !source) return fail(reply, 404, ERROR_CODES.notFound, 'Message not found.')
    if (!archive) return fail(reply, 400, ERROR_CODES.validation, 'No Archive folder exists on this account.')
    if (archive.id === source.id) {
      return reply.send({ ok: true, data: { moved: true, folderId: archive.id } })
    }
    try {
      await moveMessageTo(account, message, source, archive)
    } catch (err) {
      req.log.warn({ err, messageId: message.id }, 'archive against Zoho failed')
      return fail(reply, 502, ERROR_CODES.upstreamError, 'Could not archive the message on Zoho Mail. Try again in a moment.')
    }
    return reply.send({ ok: true, data: { moved: true, folderId: archive.id } })
  })

  app.delete(`${API_PREFIX}/messages/:id`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const { id } = req.params as IdParam
    const message = id ? getMessageForUser(db, id, user.id) : undefined
    if (!message) return fail(reply, 404, ERROR_CODES.notFound, 'Message not found.')
    const account = getAccount(db, message.accountId)
    const source = getFolderById(db, message.folderId)
    if (!account || !source) return fail(reply, 404, ERROR_CODES.notFound, 'Message not found.')
    const folders = listFolders(db, account.id)
    const trash = folders.find((folder) => folder.role === 'trash')
    if (trash && source.role !== 'trash') {
      try {
        await moveMessageTo(account, message, source, trash)
      } catch (err) {
        req.log.warn({ err, messageId: message.id }, 'trash move against Zoho failed')
        return fail(reply, 502, ERROR_CODES.upstreamError, 'Could not move the message to Trash. Try again in a moment.')
      }
      return reply.send({ ok: true, data: { deleted: true, trashed: true } })
    }
    try {
      await gateway.deleteMessages(credentialsFromAccount(account), source.path, [message.uid])
    } catch (err) {
      req.log.warn({ err, messageId: message.id }, 'permanent delete against Zoho failed')
      return fail(reply, 502, ERROR_CODES.upstreamError, 'Could not delete the message on Zoho Mail. Try again in a moment.')
    }
    deleteMessageLocal(db, message.id)
    if (deps.engine) void deps.engine.syncAccount(account.id).catch(() => undefined)
    return reply.send({ ok: true, data: { deleted: true, trashed: false } })
  })

  // ── Bulk organization (M3) ─────────────────────────────────────────────────
  app.post(`${API_PREFIX}/messages/bulk`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const parsed = parseBody(bulkMessagesRequestSchema, req.body ?? {})
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const { ids, action } = parsed.data
    let updated = 0
    let failed = 0
    let movedAny = false
    let syncAccountId: string | null = null
    for (const id of ids) {
      const message = getMessageForUser(db, id, user.id)
      if (!message) {
        failed += 1
        continue
      }
      const account = getAccount(db, message.accountId)
      const folder = getFolderById(db, message.folderId)
      if (!account || !folder) {
        failed += 1
        continue
      }
      const creds = credentialsFromAccount(account)
      try {
        if (action === 'read' || action === 'unread') {
          const read = action === 'read'
          if (message.seen !== read) await gateway.setSeen(creds, folder.path, message.uid, read)
          updateMessageFlags(db, message.id, { seen: read }, now())
          updated += 1
        } else if (action === 'star' || action === 'unstar') {
          const on = action === 'star'
          await gateway.setFlagged(creds, folder.path, message.uid, on)
          updateMessageFlags(db, message.id, { starred: on, flagged: on }, now())
          updated += 1
        } else if (action === 'archive') {
          const archive =
            listFolders(db, account.id).find((item) => item.role === 'archive') ??
            listFolders(db, account.id).find((item) => item.path.toLowerCase() === 'archive')
          if (!archive) throw new Error('No archive folder')
          if (archive.id !== folder.id) {
            await gateway.moveMessage(creds, folder.path, message.uid, archive.path)
            deleteMessageLocal(db, message.id)
            movedAny = true
            syncAccountId = account.id
          }
          updated += 1
        } else {
          const trash = listFolders(db, account.id).find((item) => item.role === 'trash')
          if (trash && folder.role !== 'trash') {
            if (trash.id !== folder.id) {
              await gateway.moveMessage(creds, folder.path, message.uid, trash.path)
              deleteMessageLocal(db, message.id)
              movedAny = true
              syncAccountId = account.id
            }
          } else {
            await gateway.deleteMessages(creds, folder.path, [message.uid])
            deleteMessageLocal(db, message.id)
            movedAny = true
            syncAccountId = account.id
          }
          updated += 1
        }
      } catch (err) {
        req.log.warn({ err, messageId: message.id, action }, 'bulk message action failed for one id')
        failed += 1
      }
    }
    if (movedAny && syncAccountId && deps.engine) {
      void deps.engine.syncAccount(syncAccountId).catch(() => undefined)
    }
    return reply.send({ ok: true, data: { updated, failed } })
  })

  // ── Send (M2) ──────────────────────────────────────────────────────────────
  app.post(`${API_PREFIX}/messages/send`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const parsed = parseBody(sendMessageRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const body = parsed.data
    const account = findAccountForUser(db, body.accountId, user.id)
    if (!account) return fail(reply, 404, ERROR_CODES.notFound, 'Account not found.')
    const to = parseRecipients(body.to)
    if (to.length === 0) {
      return fail(reply, 400, ERROR_CODES.validation, 'Add at least one valid recipient.', {
        issues: [{ path: 'to', message: 'Enter a valid email address.' }],
      })
    }
    const cc = parseRecipients(body.cc)
    const bcc = parseRecipients(body.bcc)
    if (to.length + cc.length + bcc.length > 100) {
      return fail(reply, 400, ERROR_CODES.validation, 'Too many recipients.')
    }
    const ts = now()
    const messageId = messageIdFor(ts, account.email)
    const normRfcId = (value: string | null | undefined): string | null => {
      if (!value) return null
      const angle = /<([^<>]+)>/.exec(value)
      const inner = (angle?.[1] ?? value).trim().toLowerCase()
      return inner || null
    }
    const inheritedReferences: string[] = []
    if (body.inReplyTo) {
      const parentId = normRfcId(body.inReplyTo)
      const parent = parentId
        ? listMessagesForAccount(db, account.id).find(
            (row) => normRfcId(row.messageId) === parentId,
          )
        : undefined
      if (parent) {
        inheritedReferences.push(...parent.references, ...(parent.messageId ? [parent.messageId] : []))
      }
    }
    const references = [
      ...new Set([
        ...(body.references ?? []),
        ...inheritedReferences,
        ...(body.inReplyTo ? [body.inReplyTo] : []),
      ]),
    ]
    const attachmentsResult = resolveOutgoingAttachments(body.attachments, user.id)
    if (!attachmentsResult.ok) {
      return fail(reply, 400, ERROR_CODES.validation, attachmentsResult.message)
    }
    // M10: rich HTML (sanitized, cid-only images) with plain-text fallback.
    const html = body.html?.trim() ? sanitizeMailHtml(body.html.trim()) : undefined
    const text = body.text.trim() ? body.text : html ? htmlToText(html) : body.text
    let scheduledFor: number | null = null
    if (body.scheduledAt !== undefined && body.undoSeconds !== undefined) {
      return fail(
        reply,
        400,
        ERROR_CODES.validation,
        'Choose either a scheduled time or undo-send, not both.',
      )
    }
    if (body.scheduledAt !== undefined) {
      const at = Date.parse(body.scheduledAt)
      if (!Number.isFinite(at) || at <= ts + 1000) {
        return fail(reply, 400, ERROR_CODES.validation, 'Schedule time must be in the future.')
      }
      if (at > ts + 366 * 24 * 60 * 60 * 1000) {
        return fail(reply, 400, ERROR_CODES.validation, 'Schedule time is too far in the future (max 1 year).')
      }
      scheduledFor = at
    } else if (body.undoSeconds !== undefined) {
      scheduledFor = ts + body.undoSeconds * 1000
    }
    const raw = await buildRawMessage({
      fromEmail: account.email,
      fromName: account.displayName || undefined,
      to,
      cc,
      bcc,
      subject: body.subject?.trim() ?? '',
      text,
      html,
      attachments: attachmentsResult.attachments,
      messageId,
      inReplyTo: body.inReplyTo || undefined,
      references,
      dateMs: ts,
    })
    const recipients = [...to, ...cc, ...bcc].map((address) => address.email)
    const creds = credentialsFromAccount(account)
    if (scheduledFor !== null) {
      // M10: undo-send / scheduled-send — store the already-built raw MIME
      // message and let ScheduledSendService deliver at the due time.
      const queued = deps.scheduled.enqueue({
        userId: user.id,
        accountId: account.id,
        raw,
        recipients,
        subject: body.subject?.trim() ?? '',
        scheduledFor,
      })
      discardUploads(
        body.attachments?.map((attachment) => attachment.uploadId),
        user.id,
      )
      if (body.draftMessageId) {
        try {
          await removeDraftByRfcId(account, body.draftMessageId)
        } catch (err) {
          req.log.warn({ err, accountId: account.id }, 'queued send draft cleanup failed')
        }
      }
      return reply.send({
        ok: true,
        data: {
          sent: false as const,
          scheduled: true as const,
          scheduledId: queued.id,
          scheduledFor: new Date(queued.scheduledFor).toISOString(),
          ...(body.undoSeconds !== undefined ? { undoSeconds: body.undoSeconds } : {}),
        },
      })
    }
    const sendRaw = deps.sendRaw ?? sendRawViaSmtp
    try {
      await sendRaw(creds, raw, {
        from: account.email,
        to: recipients,
      })
    } catch (err) {
      req.log.error({ err, accountId: account.id }, 'mail send failed at SMTP')
      return fail(
        reply,
        502,
        ERROR_CODES.upstreamError,
        'Zoho Mail rejected the message. Check the recipients and try again.',
      )
    }
    discardUploads(
      body.attachments?.map((attachment) => attachment.uploadId),
      user.id,
    )

    let savedToSent = false
    if (body.draftMessageId) {
      try {
        await removeDraftByRfcId(account, body.draftMessageId)
      } catch (err) {
        req.log.warn({ err, accountId: account.id }, 'mail sent but draft cleanup failed')
      }
    }
    try {
      const sentFolder =
        listFolders(db, account.id).find((folder) => folder.role === 'sent') ?? {
          path: 'Sent',
        }
      const sentPath = sentFolder.path
      const targetId = normRfcId(messageId)
      const findCopy = async (): Promise<boolean> => {
        try {
          const remoteFolders = await gateway.listFolders(creds)
          const remoteSent =
            remoteFolders.find((folder) => folder.path === sentPath) ??
            remoteFolders.find((folder) => folder.specialUse?.toLowerCase() === '\\sent')
          const uidNext = remoteSent?.uidNext
          if (!remoteSent || !uidNext || uidNext <= 1) return false
          const envelopes = await gateway.fetchEnvelopes(
            creds,
            remoteSent.path,
            Math.max(1, uidNext - 12),
            uidNext - 1,
          )
          return envelopes.some((envelope) => normRfcId(envelope.messageId) === targetId)
        } catch {
          return false
        }
      }
      // Zoho SMTP usually auto-saves the sent message to Sent. Look for that
      // copy before appending our own, otherwise every send shows up twice.
      for (let attempt = 0; attempt < 4 && !savedToSent; attempt += 1) {
        if (await findCopy()) {
          savedToSent = true
          break
        }
        if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 350))
      }
      if (!savedToSent) {
        await gateway.appendMessage(creds, sentPath, raw, ['\\Seen'])
        savedToSent = true
      }
      if (deps.engine) {
        void deps.engine.syncAccount(account.id).catch(() => undefined)
      }
    } catch (err) {
      req.log.warn({ err, accountId: account.id }, 'mail sent but Sent copy check/append failed')
    }
    return reply.send({ ok: true, data: { sent: true, savedToSent } })
  })

  // ── Search (M3) ────────────────────────────────────────────────────────────
  app.get(`${API_PREFIX}/search`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const query = req.query as { q?: string; limit?: string; cursor?: string } | undefined
    const raw = typeof query?.q === 'string' ? query.q.trim() : ''
    if (!raw) {
      return fail(reply, 400, ERROR_CODES.validation, 'Enter a search query (text or an operator like is:unread).')
    }
    const tokens = raw.match(/(?:[^\s"]+|"[^"]*")+/g) ?? []
    let textParts: string[] = []
    let from: string | undefined
    let subject: string | undefined
    let folder: string | undefined
    let unread: boolean | undefined
    let hasAttachment: boolean | undefined
    for (const token of tokens) {
      const m = /^([a-zA-Z]+):(.*)$/.exec(token)
      const value = m ? m[2]!.replace(/^"|"$/g, '').trim() : ''
      if (m && value) {
        const key = m[1]!.toLowerCase()
        if (key === 'from') {
          from = value
          continue
        }
        if (key === 'subject') {
          subject = value
          continue
        }
        if (key === 'in' || key === 'folder') {
          folder = value.replace(/^in:/i, '')
          continue
        }
        if (key === 'is') {
          const flag = value.toLowerCase()
          if (flag === 'unread') {
            unread = true
            continue
          }
          if (flag === 'read') {
            unread = false
            continue
          }
        }
        if (key === 'has') {
          const what = value.toLowerCase()
          if (what === 'attachment' || what === 'attachments') {
            hasAttachment = true
            continue
          }
        }
      }
      textParts.push(token.replace(/^"|"$/g, ''))
    }
    textParts = textParts.filter(Boolean)
    if (!textParts.length && !from && !subject && !folder && unread !== true && hasAttachment !== true) {
      return fail(
        reply,
        400,
        ERROR_CODES.validation,
        'No search terms found. Try words, or operators like from:, subject:, is:unread, has:attachment, in:inbox.',
      )
    }
    const limitRaw = typeof query?.limit === 'string' ? Number.parseInt(query.limit, 10) : 50
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 100) : 50
    const beforeCursor = parseMessageCursor(query?.cursor)
    const filters: MessageSearchFilters = {
      text: textParts.length ? textParts.join(' ') : undefined,
      from,
      subject,
      folder,
      unread: unread === true ? true : undefined,
      hasAttachment: hasAttachment === true ? true : undefined,
      limit,
      beforeCursor,
    }
    const rows = searchMessagesForUser(db, user.id, filters)
    const items = rows.map(serializeMessageSummary)
    const total = countSearchMessagesForUser(db, user.id, { ...filters, beforeCursor: undefined })
    const last = rows[rows.length - 1]
    const nextCursor = rows.length === limit && last ? messageCursorOf(last) : null
    return reply.send({ ok: true, data: { items, total, nextCursor } })
  })

  // ── Drafts (M2) ────────────────────────────────────────────────────────────
  app.post(`${API_PREFIX}/drafts`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const parsed = parseBody(saveDraftRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const body = parsed.data
    const account = findAccountForUser(db, body.accountId, user.id)
    if (!account) return fail(reply, 404, ERROR_CODES.notFound, 'Account not found.')
    const to = parseRecipients(body.to)
    const cc = parseRecipients(body.cc)
    const bcc = parseRecipients(body.bcc)
    const ts = now()
    const existingId = body.messageId?.trim() || null
    const rfcId = existingId ?? messageIdFor(ts, account.email)
    let rawAttachments: import('../mail/send.ts').RawAttachmentInput[] = []
    if (body.attachments) {
      const attachmentsResult = resolveOutgoingAttachments(body.attachments, user.id)
      if (!attachmentsResult.ok) {
        return fail(reply, 400, ERROR_CODES.validation, attachmentsResult.message)
      }
      rawAttachments = attachmentsResult.attachments
    } else if (existingId) {
      // Preserve attachments cached on the existing local Drafts row when the
      // client updates text/subject without sending an attachment list.
      const draftFolder = listFolders(db, account.id).find((folder) => folder.role === 'drafts')
      const localDraft = draftFolder
        ? listMessages(db, { folderId: draftFolder.id, limit: 200 }).find(
            (message) => normRfc(message.messageId) === normRfc(existingId),
          )
        : undefined
      if (localDraft) {
        for (const att of listAttachmentsForMessage(db, localDraft.id)) {
          if (att.storedPath && existsSync(att.storedPath)) {
            rawAttachments.push({
              filename: att.filename,
              contentType: att.contentType,
              content: readFileSync(att.storedPath),
              contentId: att.contentId,
            })
          }
        }
      }
    }
    const raw = await buildRawMessage({
      fromEmail: account.email,
      fromName: account.displayName || undefined,
      to,
      cc,
      bcc,
      subject: body.subject?.trim() ?? '',
      text: body.text,
      attachments: rawAttachments,
      messageId: rfcId,
      dateMs: ts,
    })
    const creds = credentialsFromAccount(account)
    const draftsPath = listFolders(db, account.id).find((folder) => folder.role === 'drafts')?.path ?? 'Drafts'
    try {
      let replaced = false
      if (existingId) {
        const previous = await removeDraftByRfcId(account, existingId)
        replaced = previous.uids.length > 0 || previous.localRemoved > 0
      }
      await gateway.appendMessage(creds, draftsPath, raw, ['\\Draft', '\\Seen'])
      if (deps.engine) void deps.engine.syncAccount(account.id).catch(() => undefined)
      return reply.send({ ok: true, data: { saved: true, messageId: rfcId, replaced } })
    } catch (err) {
      req.log.error({ err, accountId: account.id }, 'draft save failed')
      return fail(
        reply,
        502,
        ERROR_CODES.upstreamError,
        'Could not save the draft to Zoho Mail. Try again in a moment.',
      )
    }
  })

  app.delete(`${API_PREFIX}/drafts`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const query = req.query as { accountId?: string; messageId?: string } | undefined
    const accountId = typeof query?.accountId === 'string' ? query.accountId : ''
    const rfcId = typeof query?.messageId === 'string' ? query.messageId.trim() : ''
    if (!accountId || !rfcId) {
      return fail(reply, 400, ERROR_CODES.validation, 'accountId and messageId are required.')
    }
    const account = findAccountForUser(db, accountId, user.id)
    if (!account) return fail(reply, 404, ERROR_CODES.notFound, 'Account not found.')
    try {
      const result = await removeDraftByRfcId(account, rfcId)
      if (deps.engine) void deps.engine.syncAccount(account.id).catch(() => undefined)
      return reply.send({
        ok: true,
        data: { deleted: true, removed: result.uids.length + result.localRemoved },
      })
    } catch (err) {
      req.log.error({ err, accountId: account.id }, 'draft delete failed')
      return fail(
        reply,
        502,
        ERROR_CODES.upstreamError,
        'Could not delete the draft from Zoho Mail. Try again in a moment.',
      )
    }
  })

  // ── Conversation thread (M2) ───────────────────────────────────────────────
  app.get(`${API_PREFIX}/messages/:id/thread`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const { id } = req.params as IdParam
    const message = id ? getMessageForUser(db, id, user.id) : undefined
    if (!message) return fail(reply, 404, ERROR_CODES.notFound, 'Message not found.')
    const folders = listFolders(db, message.accountId)
    const roleByFolder = new Map(folders.map((folder) => [folder.id, folder.role]))
    const norm = (value: string | null | undefined): string | null => {
      if (!value) return null
      const trimmed = value.trim()
      if (!trimmed) return null
      const angle = /<([^<>]+)>/.exec(trimmed)
      const inner = (angle?.[1] ?? trimmed).trim().toLowerCase()
      return inner.length > 0 ? inner : null
    }
    const rows = listMessagesForAccount(db, message.accountId)
    const byMessageId = new Map<string, Message>()
    for (const row of rows) {
      const key = norm(row.messageId)
      if (key && !byMessageId.has(key)) byMessageId.set(key, row)
    }
    const keyOf = (row: Message): string => {
      let key = row.threadId ?? norm(row.messageId) ?? row.id
      const seen = new Set<string>()
      for (let hop = 0; hop < 25; hop += 1) {
        if (seen.has(key)) break
        seen.add(key)
        const parent = byMessageId.get(key)
        if (!parent) break
        const next = parent.threadId ?? norm(parent.messageId) ?? parent.id
        if (next === key) break
        key = next
      }
      return key
    }
    const targetKey = keyOf(message)
    const hiddenRoles = new Set(['trash', 'spam'])
    const targetRole = roleByFolder.get(message.folderId) ?? 'other'
    const dedup = new Map<string, Message>()
    for (const row of rows) {
      if (keyOf(row) !== targetKey) continue
      const role = roleByFolder.get(row.folderId) ?? 'other'
      if (hiddenRoles.has(role) && role !== targetRole) continue
      const dedupKey = norm(row.messageId) ?? row.id
      if (!dedup.has(dedupKey)) dedup.set(dedupKey, row)
    }
    const items = [...dedup.values()]
      .sort((a, b) => a.dateMs - b.dateMs || a.id.localeCompare(b.id))
      .slice(-100)
      .map(serializeMessageSummary)
    return reply.send({ ok: true, data: { items } })
  })

  // ── Attachments ────────────────────────────────────────────────────────────
  app.get(`${API_PREFIX}/attachments/:id`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const { id } = req.params as IdParam
    const found = id ? getAttachmentForUser(db, id, user.id) : undefined
    if (!found) return fail(reply, 404, ERROR_CODES.notFound, 'Attachment not found.')
    const { attachment, messageId } = found
    let storedPath =
      attachment.storedPath && existsSync(attachment.storedPath) ? attachment.storedPath : null
    if (storedPath) {
      // Touch LRU timestamp for cache pruning.
      setAttachmentCache(db, attachment.id, storedPath, now())
    } else {
      // M9: binary was pruned (or missing) — re-fetch the body from Zoho and
      // restore the same attachment row/cache path instead of losing access.
      const message = getMessageForUser(db, messageId, user.id)
      const account = message ? getAccount(db, message.accountId) : undefined
      const folder = message ? getFolderById(db, message.folderId) : undefined
      if (!message || !account || !folder) {
        return fail(reply, 404, ERROR_CODES.notFound, 'Attachment not found.')
      }
      let body
      try {
        body = await gateway.fetchBody(credentialsFromAccount(account), folder.path, message.uid)
      } catch {
        return fail(reply, 502, ERROR_CODES.upstreamError, 'Could not fetch the attachment from Zoho Mail.')
      }
      const remote = body?.attachments.find(
        (candidate) =>
          (attachment.partId !== null && candidate.partId === attachment.partId) ||
          (candidate.filename === attachment.filename &&
            candidate.contentType === attachment.contentType &&
            candidate.sizeBytes === attachment.sizeBytes),
      )
      if (!remote) return fail(reply, 404, ERROR_CODES.notFound, 'Attachment not found.')
      const ts = now()
      const dir = join(config.dataDir, 'attachments', message.id)
      mkdirSync(dir, { recursive: true })
      storedPath = join(dir, `${attachment.id}.bin`)
      writeFileSync(storedPath, remote.content)
      setAttachmentCache(db, attachment.id, storedPath, ts)
      const text = extractAttachmentText(attachment.filename, attachment.contentType, remote.content) ?? ''
      indexAttachmentText(db, {
        attachmentId: attachment.id,
        messageId: message.id,
        userId: user.id,
        filename: attachment.filename,
        text,
        nowMs: ts,
      })
      pruneAttachmentCache({
        db,
        maxBytes: config.attachmentCacheMaxBytes,
        maxAgeMs: config.attachmentCacheTtlMs,
        nowMs: ts,
        attachmentsDir: join(config.dataDir, 'attachments'),
      })
    }
    const wantsInline =
      (req.query as { inline?: string } | undefined)?.inline === '1' &&
      /^image\/(?:png|jpe?g|gif|webp)$/i.test(attachment.contentType)
    reply
      .header('Content-Type', attachment.contentType || 'application/octet-stream')
      .header(
        'Content-Disposition',
        wantsInline
          ? `inline; ${fileNameDisposition(attachment.filename).replace(/^attachment; /, '')}`
          : fileNameDisposition(attachment.filename),
      )
      .header('X-Content-Type-Options', 'nosniff')
      .header('Content-Security-Policy', "sandbox; default-src 'none'")
      .header('Cache-Control', 'private, max-age=3600')
    return reply.send(createReadStream(storedPath))
  })
}
