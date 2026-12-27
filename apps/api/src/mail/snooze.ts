import {
  findMessageIdByRfcIdForUser,
  getAccount,
  listDueSnoozes,
  markSnoozeDone,
  markSnoozeFailed,
  recordSnoozeFailure,
  type Db,
} from '@mailx/db'
import { credentialsFromAccount, type MailGateway, type RemoteFolder } from './types.ts'
import type { SnoozePushEvent } from './push.ts'

export type SnoozeNotifier = {
  notifySnoozeReturned(event: SnoozePushEvent): Promise<{ sent: number; failed: number }>
  notifySnoozeFailed(event: SnoozePushEvent): Promise<{ sent: number; failed: number }>
}

export type SnoozeEngineOptions = {
  db: Db
  gateway: MailGateway
  notifier?: SnoozeNotifier
  /** Give up after this many failed restore attempts (default 5). */
  maxAttempts?: number
  /** First retry delay; doubles per attempt (default 60s). */
  backoffMs?: number
  /** Upper bound for retry backoff (default 30m). */
  maxBackoffMs?: number
  log?: (fields: Record<string, unknown>, message: string) => void
  onRestored?: (accountId: string) => void | Promise<void>
}

function normalizeRfcId(value: string | null | undefined): string | null {
  if (!value) return null
  const angle = /<([^<>]+)>/.exec(value)
  const inner = (angle?.[1] ?? value).trim().toLowerCase()
  return inner || null
}

function findSnoozeFolder(folders: RemoteFolder[]): RemoteFolder | undefined {
  return (
    folders.find((folder) => /snooze/i.test(folder.specialUse ?? '')) ??
    folders.find((folder) => /^snoozed?$/i.test(folder.name) || /^snoozed?$/i.test(folder.path))
  )
}

/**
 * Restores snoozed messages: when a snooze job is due, locate the message by
 * RFC Message-ID in the mailbox's Snoozed folder (UIDs change after moves) and
 * move it back to the folder it came from. M9 adds bounded exponential retries,
 * a final failure alert, and a return push once the message is synced back.
 */
export class SnoozeEngine {
  private timer: NodeJS.Timeout | null = null
  private running = false
  private readonly maxAttempts: number
  private readonly backoffMs: number
  private readonly maxBackoffMs: number

  constructor(private readonly opts: SnoozeEngineOptions) {
    this.maxAttempts = Math.max(1, opts.maxAttempts ?? 5)
    this.backoffMs = Math.max(0, opts.backoffMs ?? 60_000)
    this.maxBackoffMs = Math.max(this.backoffMs, opts.maxBackoffMs ?? 30 * 60_000)
  }

  async sweep(nowMs: number): Promise<{ restored: number; failed: number }> {
    const jobs = listDueSnoozes(this.opts.db, nowMs)
    let restored = 0
    let failed = 0
    for (const job of jobs) {
      let matchSubject = job.subject
      try {
        const account = getAccount(this.opts.db, job.accountId)
        if (!account) throw new Error('Account not found')
        const creds = credentialsFromAccount(account)
        const folders = await this.opts.gateway.listFolders(creds)
        const snoozeFolder = findSnoozeFolder(folders)
        if (!snoozeFolder) throw new Error('Snoozed folder not found')
        if (!snoozeFolder.uidNext || snoozeFolder.uidNext <= 1) {
          throw new Error('Snoozed message not found')
        }
        const envelopes = await this.opts.gateway.fetchEnvelopes(
          creds,
          snoozeFolder.path,
          Math.max(1, snoozeFolder.uidNext - 200),
          snoozeFolder.uidNext - 1,
        )
        const target = normalizeRfcId(job.rfcMessageId)
        const matches = envelopes.filter((env) => normalizeRfcId(env.messageId) === target)
        const match = matches[matches.length - 1]
        if (!match) throw new Error('Snoozed message not found')
        const returnFolder = folders.find((folder) => folder.path === job.returnPath)
        const returnPath = returnFolder?.path ?? 'INBOX'
        await this.opts.gateway.moveMessage(creds, snoozeFolder.path, match.uid, returnPath)
        markSnoozeDone(this.opts.db, job.id, nowMs)
        restored += 1
        matchSubject = match.subject || job.subject
        this.opts.log?.({ jobId: job.id, accountId: job.accountId, returnPath }, 'snooze restored')

        // Sync back into the local store first so the push can deep-link to the
        // restored message; onRestored may be async (index awaits syncAccount).
        let syncedMessageId = job.messageId
        try {
          await this.opts.onRestored?.(job.accountId)
          const foundId = findMessageIdByRfcIdForUser(
            this.opts.db,
            job.userId,
            job.accountId,
            job.rfcMessageId,
          )
          if (foundId) syncedMessageId = foundId
        } catch (err) {
          this.opts.log?.({ jobId: job.id, err: String(err) }, 'snooze restore sync failed')
        }
        if (this.opts.notifier) {
          try {
            await this.opts.notifier.notifySnoozeReturned({
              userId: job.userId,
              accountId: job.accountId,
              jobId: job.id,
              messageId: syncedMessageId,
              subject: matchSubject || 'Snoozed message',
            })
          } catch (err) {
            this.opts.log?.({ jobId: job.id, err: String(err) }, 'snooze return push failed')
          }
        }
      } catch (err) {
        failed += 1
        const message = err instanceof Error ? err.message : String(err)
        const nextAttempts = job.attempts + 1
        if (nextAttempts >= this.maxAttempts) {
          markSnoozeFailed(this.opts.db, job.id, message, nowMs)
          this.opts.log?.(
            { jobId: job.id, attempts: nextAttempts, err: message },
            'snooze restore permanently failed',
          )
          if (this.opts.notifier) {
            try {
              await this.opts.notifier.notifySnoozeFailed({
                userId: job.userId,
                accountId: job.accountId,
                jobId: job.id,
                messageId: job.messageId,
                subject: matchSubject || 'Snoozed message',
                error: message,
              })
            } catch (notifyErr) {
              this.opts.log?.({ jobId: job.id, err: String(notifyErr) }, 'snooze failure push failed')
            }
          }
        } else {
          const delay = Math.min(this.backoffMs * 2 ** (nextAttempts - 1), this.maxBackoffMs)
          recordSnoozeFailure(this.opts.db, job.id, message, nowMs + delay)
          this.opts.log?.(
            { jobId: job.id, attempts: nextAttempts, nextAttemptAt: nowMs + delay, err: message },
            'snooze restore failed; will retry',
          )
        }
      }
    }
    return { restored, failed }
  }

  start(intervalMs: number): void {
    if (this.timer) return
    const tick = () => {
      if (this.running) return
      this.running = true
      void this.sweep(Date.now())
        .catch((err) => this.opts.log?.({ err: String(err) }, 'snooze sweep failed'))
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
