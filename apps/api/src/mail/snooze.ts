import {
  getAccount,
  listDueSnoozes,
  markSnoozeDone,
  recordSnoozeFailure,
  type Db,
} from '@mailx/db'
import { credentialsFromAccount, type MailGateway, type RemoteFolder } from './types.ts'

export type SnoozeEngineOptions = {
  db: Db
  gateway: MailGateway
  log?: (fields: Record<string, unknown>, message: string) => void
  onRestored?: (accountId: string) => void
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
 * move it back to the folder it came from.
 */
export class SnoozeEngine {
  private timer: NodeJS.Timeout | null = null
  private running = false

  constructor(private readonly opts: SnoozeEngineOptions) {}

  async sweep(nowMs: number): Promise<{ restored: number; failed: number }> {
    const jobs = listDueSnoozes(this.opts.db, nowMs)
    let restored = 0
    let failed = 0
    for (const job of jobs) {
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
        this.opts.onRestored?.(job.accountId)
        this.opts.log?.({ jobId: job.id, accountId: job.accountId, returnPath }, 'snooze restored')
      } catch (err) {
        failed += 1
        const message = err instanceof Error ? err.message : String(err)
        recordSnoozeFailure(this.opts.db, job.id, message)
        this.opts.log?.({ jobId: job.id, err: message }, 'snooze restore failed')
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
