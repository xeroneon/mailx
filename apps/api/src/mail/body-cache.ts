import { snippetOf, newId } from '@mailx/core'
import {
  getAccount,
  getFolderById,
  getMessageById,
  listFolders,
  listMessagesNeedingBody,
  replaceAttachments,
  updateMessageBody,
  type Db,
  type Folder,
  type MailAccount,
  type Message,
} from '@mailx/db'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ApiConfig } from '../config.ts'
import { indexAttachmentsForMessage, pruneAttachmentCache } from './attachment-cache.ts'
import { credentialsFromAccount, type MailGateway } from './types.ts'

export type BodyCacheLog = (fields: Record<string, unknown>, message: string) => void

export type MessageBodyServiceOptions = {
  db: Db
  config: ApiConfig
  gateway: MailGateway
  now?: () => number
  log?: BodyCacheLog
}

const PREFETCH_BATCH_SIZE = 10

/**
 * Single owner of "fetch a message body from IMAP once, cache it in SQLite +
 * attachments dir". Opening a message and the background prefetcher share the
 * same in-flight promises so a message is never fetched twice concurrently, and
 * recent messages can be warmed ahead of the first click so the reader opens
 * instantly.
 */
export class MessageBodyService {
  private readonly db: Db
  private readonly config: ApiConfig
  private readonly gateway: MailGateway
  private readonly now: () => number
  private readonly log: BodyCacheLog
  private readonly inFlight = new Map<string, Promise<Message | null>>()
  private readonly accountQueue: string[] = []
  private readonly queuedAccounts = new Set<string>()
  private pumping = false

  constructor(opts: MessageBodyServiceOptions) {
    this.db = opts.db
    this.config = opts.config
    this.gateway = opts.gateway
    this.now = opts.now ?? (() => Date.now())
    this.log = opts.log ?? (() => undefined)
  }

  /** Fetch the body from IMAP on first open, cache it, and return the detail row. */
  ensureDetail(message: Message, account: MailAccount, folder: Folder): Promise<Message | null> {
    if (message.fetchedBodyAt !== null) return Promise.resolve(message)
    const pending = this.inFlight.get(message.id)
    if (pending) return pending
    const run = (async () => {
      const body = await this.gateway.fetchBody(
        credentialsFromAccount(account),
        folder.path,
        message.uid,
      )
      if (!body) return null
      const fresh = getMessageById(this.db, message.id) ?? message
      if (fresh.fetchedBodyAt !== null) return fresh
      return this.storeBody(fresh, account, body, this.now())
    })()
    this.inFlight.set(message.id, run)
    return run.finally(() => {
      if (this.inFlight.get(message.id) === run) this.inFlight.delete(message.id)
    })
  }

  private storeBody(
    message: Message,
    account: MailAccount,
    body: NonNullable<Awaited<ReturnType<MailGateway['fetchBody']>>>,
    ts: number,
  ): Message {
    const stamped = body.attachments.map((att) => {
      const id = newId('att')
      const dir = join(this.config.dataDir, 'attachments', message.id)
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
    replaceAttachments(this.db, message.id, stamped)
    indexAttachmentsForMessage(this.db, {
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
      db: this.db,
      maxBytes: this.config.attachmentCacheMaxBytes,
      maxAgeMs: this.config.attachmentCacheTtlMs,
      nowMs: ts,
      attachmentsDir: join(this.config.dataDir, 'attachments'),
    })
    const updated = updateMessageBody(this.db, message.id, {
      bodyText: body.text,
      bodyHtml: body.html,
      snippet: snippetOf(body.snippetSource || message.subject, 180),
      hasAttachments: stamped.length > 0,
      fetchedAt: ts,
    })
    return updated ?? message
  }

  /** Queue a background warm-up of the newest uncached bodies for an account. */
  prefetchAccount(accountId: string): void {
    if (this.config.bodyPrefetchLimit <= 0) return
    if (this.queuedAccounts.has(accountId)) return
    this.queuedAccounts.add(accountId)
    this.accountQueue.push(accountId)
    void this.pump()
  }

  /** Wait for queued prefetch work to settle (tests). */
  async idle(): Promise<void> {
    while (this.pumping || this.accountQueue.length > 0) {
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    await Promise.allSettled([...this.inFlight.values()])
  }

  private async pump(): Promise<void> {
    if (this.pumping) return
    this.pumping = true
    try {
      while (this.accountQueue.length > 0) {
        const accountId = this.accountQueue.shift() as string
        this.queuedAccounts.delete(accountId)
        try {
          await this.prefetchAccountNow(accountId)
        } catch (err) {
          this.log({ accountId, err: String(err) }, 'mail body prefetch failed')
        }
      }
    } finally {
      this.pumping = false
    }
  }

  private async prefetchAccountNow(accountId: string): Promise<void> {
    const account = getAccount(this.db, accountId)
    if (!account) return
    const rows = listMessagesNeedingBody(this.db, accountId, this.config.bodyPrefetchLimit)
    if (rows.length === 0) return
    const folders = new Map(listFolders(this.db, accountId).map((folder) => [folder.id, folder]))
    const byFolder = new Map<string, Message[]>()
    for (const row of rows) {
      if (!folders.has(row.folderId)) continue
      const list = byFolder.get(row.folderId) ?? []
      list.push(row)
      byFolder.set(row.folderId, list)
    }
    for (const [folderId, list] of byFolder) {
      const folder = folders.get(folderId) as Folder
      for (let index = 0; index < list.length; index += PREFETCH_BATCH_SIZE) {
        const chunk = list.slice(index, index + PREFETCH_BATCH_SIZE)
        await this.prefetchBatch(account, folder, chunk)
      }
    }
  }

  private async prefetchBatch(account: MailAccount, folder: Folder, chunk: Message[]): Promise<void> {
    const pending = chunk.filter(
      (message) => message.fetchedBodyAt === null && !this.inFlight.has(message.id),
    )
    if (pending.length === 0) return
    const creds = credentialsFromAccount(account)
    const deferred = pending.map((message) => {
      let resolve: (value: Message | null) => void = () => undefined
      const promise = new Promise<Message | null>((done) => {
        resolve = done
      })
      return { message, promise, resolve }
    })
    for (const item of deferred) this.inFlight.set(item.message.id, item.promise)

    try {
      if (this.gateway.fetchBodies) {
        const bodies = await this.gateway.fetchBodies(
          creds,
          folder.path,
          pending.map((message) => message.uid),
        )
        const byUid = new Map(bodies.map((entry) => [entry.uid, entry.body]))
        const ts = this.now()
        for (const item of deferred) {
          try {
            const fresh = getMessageById(this.db, item.message.id)
            if (!fresh || fresh.fetchedBodyAt !== null) {
              item.resolve(fresh ?? null)
              continue
            }
            const body = byUid.get(item.message.uid)
            item.resolve(body ? this.storeBody(fresh, account, body, ts) : null)
          } catch (err) {
            this.log({ messageId: item.message.id, err: String(err) }, 'mail body store failed')
            item.resolve(null)
          }
        }
      } else {
        for (const item of deferred) {
          try {
            const body = await this.gateway.fetchBody(creds, folder.path, item.message.uid)
            const fresh = getMessageById(this.db, item.message.id)
            if (body && fresh && fresh.fetchedBodyAt === null) {
              item.resolve(this.storeBody(fresh, account, body, this.now()))
            } else {
              item.resolve(fresh ?? null)
            }
          } catch (err) {
            this.log({ messageId: item.message.id, err: String(err) }, 'mail body prefetch failed')
            item.resolve(null)
          }
        }
      }
    } catch (err) {
      this.log({ folder: folder.path, err: String(err) }, 'mail body prefetch batch failed')
      for (const item of deferred) item.resolve(null)
    } finally {
      for (const item of deferred) {
        if (this.inFlight.get(item.message.id) === item.promise) {
          this.inFlight.delete(item.message.id)
        }
      }
    }
  }
}
