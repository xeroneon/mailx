import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { newId } from '@mailx/core'
import {
  cancelScheduledSendForUser,
  claimScheduledSend,
  createScheduledSend,
  getAccount,
  getScheduledSend,
  getScheduledSendForUser,
  listDueScheduledSends,
  listFolders,
  listScheduledSendsForUser,
  retryFailedScheduledSend,
  markScheduledSendFailed,
  markScheduledSendSent,
  rescheduleScheduledSend,
  type Db,
  type ScheduledSend,
} from '@mailx/db'
import { credentialsFromAccount, type MailGateway } from './types.ts'
import { sendRawViaSmtp, type RawMailer } from './send.ts'

export type ScheduledSendServiceOptions = {
  db: Db
  gateway: MailGateway
  dataDir: string
  now?: () => number
  sendRaw?: RawMailer
  /** Retry count after a failed attempt before marking failed (default 2 extra). */
  maxRetries?: number
  retryDelayMs?: number
  log?: (fields: Record<string, unknown>, message: string) => void
  onSent?: (accountId: string) => void | Promise<void>
}

function messageIdFromRaw(raw: Buffer): string | null {
  const head = raw.subarray(0, Math.min(raw.length, 16_384)).toString('utf8')
  const match = /^message-id:\s*(.+)$/im.exec(head)
  return match?.[1]?.trim() ?? null
}

function normRfc(value: string | null | undefined): string | null {
  if (!value) return null
  const angle = /<([^<>]+)>/.exec(value)
  const inner = (angle?.[1] ?? value).trim().toLowerCase()
  return inner || null
}

export class ScheduledSendService {
  private timer: NodeJS.Timeout | null = null
  private running = false
  private readonly maxRetries: number
  private readonly retryDelayMs: number

  constructor(private readonly opts: ScheduledSendServiceOptions) {
    this.maxRetries = Math.max(0, opts.maxRetries ?? 2)
    this.retryDelayMs = Math.max(0, opts.retryDelayMs ?? 60_000)
  }

  get now(): number {
    return (this.opts.now ?? Date.now)()
  }

  private scheduledDir(): string {
    const dir = join(this.opts.dataDir, 'scheduled')
    mkdirSync(dir, { recursive: true })
    return dir
  }

  enqueue(input: {
    userId: string
    accountId: string
    raw: Buffer
    recipients: string[]
    subject: string
    scheduledFor: number
  }): ScheduledSend {
    const id = newId('snd')
    const dir = this.scheduledDir()
    const rawPath = join(dir, `${id}.eml`)
    writeFileSync(rawPath, input.raw, { mode: 0o600 })
    try {
      return createScheduledSend(this.opts.db, {
        id,
        userId: input.userId,
        accountId: input.accountId,
        rawPath,
        recipients: input.recipients,
        subject: input.subject,
        scheduledFor: input.scheduledFor,
        now: this.now,
      })
    } catch (err) {
      try {
        unlinkSync(rawPath)
      } catch {
        // ignore
      }
      throw err
    }
  }

  getForUser(userId: string, id: string): ScheduledSend | undefined {
    return getScheduledSendForUser(this.opts.db, id, userId)
  }

  listForUser(userId: string): ScheduledSend[] {
    return listScheduledSendsForUser(this.opts.db, userId)
  }

  retryFailed(userId: string, id: string): boolean {
    return retryFailedScheduledSend(this.opts.db, id, userId, this.now + 1000, this.now)
  }

  cancel(userId: string, id: string): boolean {
    const send = getScheduledSend(this.opts.db, id)
    if (!send || send.userId !== userId) return false
    const cancelled = cancelScheduledSendForUser(this.opts.db, id, userId, this.now)
    if (cancelled) this.removeRaw(send.rawPath)
    return cancelled
  }

  private removeRaw(rawPath: string): void {
    try {
      if (existsSync(rawPath)) unlinkSync(rawPath)
    } catch {
      // ignore
    }
  }

  async sweep(nowMs?: number): Promise<{ sent: number; failed: number; retried: number }> {
    const ts = nowMs ?? this.now
    const due = listDueScheduledSends(this.opts.db, ts)
    let sent = 0
    let failed = 0
    let retried = 0
    for (const send of due) {
      if (!claimScheduledSend(this.opts.db, send.id, ts)) continue
      const account = getAccount(this.opts.db, send.accountId)
      if (!account) {
        markScheduledSendFailed(this.opts.db, send.id, 'Account no longer exists', send.attempts + 1, ts)
        failed += 1
        continue
      }
      const creds = credentialsFromAccount(account)
      let raw: Buffer
      try {
        raw = readFileSync(send.rawPath)
      } catch {
        markScheduledSendFailed(this.opts.db, send.id, 'Queued message file missing', send.attempts + 1, ts)
        failed += 1
        continue
      }
      try {
        const mailer = this.opts.sendRaw ?? sendRawViaSmtp
        await mailer(creds, raw, { from: account.email, to: send.recipients })
        // Zoho SMTP usually saves its own Sent copy; append only if absent.
        try {
          await this.appendSentCopy(account.id, account.email, creds, raw)
        } catch (err) {
          this.opts.log?.({ sendId: send.id, err: String(err) }, 'scheduled send Sent-copy append failed')
        }
        markScheduledSendSent(this.opts.db, send.id, ts, send.attempts + 1)
        this.removeRaw(send.rawPath)
        sent += 1
        this.opts.log?.({ sendId: send.id, accountId: account.id }, 'scheduled send delivered')
        try {
          await this.opts.onSent?.(account.id)
        } catch {
          // Sync catches up on the next tick.
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        const attempts = send.attempts + 1
        if (attempts > this.maxRetries) {
          markScheduledSendFailed(this.opts.db, send.id, message, attempts, ts)
          failed += 1
          this.opts.log?.({ sendId: send.id, attempts, err: message }, 'scheduled send failed')
        } else {
          const next = ts + this.retryDelayMs * attempts
          rescheduleScheduledSend(this.opts.db, send.id, next, message, attempts, ts)
          retried += 1
          this.opts.log?.(
            { sendId: send.id, attempts, nextAttemptAt: next, err: message },
            'scheduled send failed; retry queued',
          )
        }
      }
    }
    return { sent, failed, retried }
  }

  private async appendSentCopy(
    accountId: string,
    _email: string,
    creds: ReturnType<typeof credentialsFromAccount>,
    raw: Buffer,
  ): Promise<void> {
    const localSent = listFolders(this.opts.db, accountId).find((folder) => folder.role === 'sent')
    const sentPath = localSent?.path ?? 'Sent'
    const targetId = normRfc(messageIdFromRaw(raw))
    let remotePath = sentPath
    try {
      const remoteFolders = await this.opts.gateway.listFolders(creds)
      const remoteSent =
        remoteFolders.find((folder) => folder.path === sentPath) ??
        remoteFolders.find((folder) => folder.specialUse?.toLowerCase() === '\\sent')
      if (remoteSent) remotePath = remoteSent.path
      if (targetId && remoteSent?.uidNext && remoteSent.uidNext > 1) {
        const envelopes = await this.opts.gateway.fetchEnvelopes(
          creds,
          remoteSent.path,
          Math.max(1, remoteSent.uidNext - 12),
          remoteSent.uidNext - 1,
        )
        if (envelopes.some((env) => normRfc(env.messageId) === targetId)) return
      }
    } catch {
      // Fall through and append; duplicate risk is better than losing Sent copy.
    }
    await this.opts.gateway.appendMessage(creds, remotePath, raw, ['\\Seen'])
  }

  start(intervalMs: number): void {
    if (this.timer) return
    const tick = () => {
      if (this.running) return
      this.running = true
      void this.sweep()
        .catch((err) => this.opts.log?.({ err: String(err) }, 'scheduled send sweep failed'))
        .finally(() => {
          this.running = false
        })
    }
    this.timer = setInterval(tick, intervalMs)
    this.timer.unref?.()
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
  }
}
