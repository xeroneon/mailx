import {
  compareFolders,
  folderRole,
  isNotifiableFolderRole,
  isSeenFlags,
  newId,
  threadRootKey,
} from '@mailx/core'
import {
  clearFolderMessages,
  deleteMessageLocal,
  getAccount,
  insertMessage,
  listAllAccounts,
  listEnabledFiltersForAccount,
  listFolders,
  setAccountSyncState,
  updateFolderSyncState,
  updateMessageFlags,
  upsertFolder,
  type Db,
} from '@mailx/db'
import { credentialsFromAccount, type MailGateway } from './types.ts'
import type { NewMailEvent } from './push.ts'

export type SyncLog = (fields: Record<string, unknown>, message: string) => void

export type SyncEngineOptions = {
  db: Db
  gateway: MailGateway
  now?: () => number
  initialLimit?: number
  log?: SyncLog
  /** Called after an incremental sync inserts unseen inbox mail (M4 push). */
  onNewMail?: (events: NewMailEvent[]) => void | Promise<void>
  /** Called after a sync pass completes (used to warm recent message bodies). */
  onSynced?: (accountId: string) => void
}

/**
 * Incremental IMAP sync (docs/PLAN.md "Sync engine"):
 * 1. LIST + STATUS every folder → upsert folders with role/counters/UID state.
 * 2. Per folder fetch envelopes by UID range from UIDNEXT (newest `initialLimit`
 *    on first sync; reset cached messages on UIDVALIDITY change).
 * 3. Insert envelopes into SQLite + FTS; advance the folder cursor.
 * Runs one account at a time; a failed account records last_sync_error and
 * never throws out of the timer.
 */
export class SyncEngine {
  private readonly db: Db
  private readonly gateway: MailGateway
  private readonly now: () => number
  private readonly initialLimit: number
  private readonly log: SyncLog
  private readonly onNewMail?: (events: NewMailEvent[]) => void | Promise<void>
  private readonly onSynced?: (accountId: string) => void
  private readonly inFlight = new Map<string, Promise<void>>()
  private timer: NodeJS.Timeout | null = null

  constructor(opts: SyncEngineOptions) {
    this.db = opts.db
    this.gateway = opts.gateway
    this.now = opts.now ?? (() => Date.now())
    this.initialLimit = Math.max(1, opts.initialLimit ?? 120)
    this.log = opts.log ?? (() => undefined)
    this.onNewMail = opts.onNewMail
    this.onSynced = opts.onSynced
  }

  /** Kick off the periodic timer (full sync now, then every `intervalMs`). */
  start(intervalMs: number): void {
    if (this.timer) return
    void this.syncAll()
    this.timer = setInterval(() => void this.syncAll(), Math.max(15_000, intervalMs))
    this.timer.unref()
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  isSyncing(accountId: string): boolean {
    return this.inFlight.has(accountId)
  }

  /** Sync every connected account (concurrently across accounts). */
  async syncAll(): Promise<void> {
    const accounts = listAllAccounts(this.db)
    await Promise.all(
      accounts.map((account) =>
        this.syncAccount(account.id).catch((err) => {
          this.log({ err, accountId: account.id }, 'mail sync sweep failed')
        }),
      ),
    )
  }

  /** Trigger a sync for one account; concurrent callers share the same run. */
  syncAccount(accountId: string): Promise<void> {
    const existing = this.inFlight.get(accountId)
    if (existing) return existing
    const run = this.runSync(accountId).finally(() => {
      this.inFlight.delete(accountId)
    })
    this.inFlight.set(accountId, run)
    return run
  }

  private async runSync(accountId: string): Promise<void> {
    const account = getAccount(this.db, accountId)
    if (!account) return
    const creds = credentialsFromAccount(account)
    const newMailEvents: NewMailEvent[] = []
    try {
      const remoteFolders = await this.gateway.listFolders(creds)
      const mapped = remoteFolders
        .map((remote) => ({ remote, role: folderRole(remote.name, remote.specialUse) }))
        .sort((a, b) =>
          compareFolders(
            { role: a.role, name: a.remote.name },
            { role: b.role, name: b.remote.name },
          ),
        )

      const folderErrors: string[] = []
      const existingByPath = new Map(listFolders(this.db, accountId).map((f) => [f.path, f]))
      const seenPaths = new Set<string>()
      const syncedAt = this.now()

      for (let index = 0; index < mapped.length; index += 1) {
        const entry = mapped[index]
        if (!entry) continue
        const { remote, role } = entry
        const previous = existingByPath.get(remote.path)
        seenPaths.add(remote.path)

        const uidValidityChanged =
          previous != null &&
          previous.uidValidity !== null &&
          remote.uidValidity !== null &&
          previous.uidValidity !== remote.uidValidity
        if (uidValidityChanged && previous) {
          clearFolderMessages(this.db, previous.id)
        }

        const folder = upsertFolder(this.db, {
          id: previous?.id ?? newId('fld'),
          accountId,
          name: remote.name,
          path: remote.path,
          delimiter: remote.delimiter,
          role,
          specialUse: remote.specialUse,
          uidValidity: remote.uidValidity ?? previous?.uidValidity ?? null,
          uidNext: uidValidityChanged ? null : (previous?.uidNext ?? null),
          unreadCount: remote.unreadCount,
          totalCount: remote.totalCount,
          sortOrder: index,
          now: syncedAt,
        })

        let fetchError: string | null = null
        const uidNext = remote.uidNext
        if (uidNext !== null) {
          const end = uidNext - 1
          let start: number | null = null
          if (folder.uidNext === null) {
            start = Math.max(1, uidNext - this.initialLimit)
          } else if (end >= folder.uidNext) {
            start = folder.uidNext
          }

          if (start !== null && start <= end) {
            try {
              const incremental =
                folder.uidNext !== null && !uidValidityChanged && start === folder.uidNext
              const envelopes = await this.gateway.fetchEnvelopes(creds, remote.path, start, end)
              for (const env of envelopes) {
                const dateMs = env.dateMs ?? env.internalDateMs ?? syncedAt
                const inserted = insertMessage(this.db, {
                  id: newId('msg'),
                  accountId,
                  folderId: folder.id,
                  uid: env.uid,
                  messageId: env.messageId,
                  threadId: threadRootKey({
                    messageId: env.messageId,
                    references: env.references ?? [],
                    inReplyTo: env.inReplyTo,
                  }),
                  references: env.references ?? [],
                  inReplyTo: env.inReplyTo,
                  subject: env.subject || '(no subject)',
                  from: env.from,
                  to: env.to,
                  cc: env.cc,
                  dateMs,
                  internalDateMs: env.internalDateMs,
                  sizeBytes: env.sizeBytes,
                  flags: env.flags,
                  seen: isSeenFlags(env.flags),
                  starred: hasFlag(env.flags, '\\Flagged'),
                  flagged: hasFlag(env.flags, '\\Flagged'),
                  answered: hasFlag(env.flags, '\\Answered'),
                  snippet: '',
                  now: syncedAt,
                })
                let filterMatched = false
                let filterMoved = false
                if (
                  role === 'inbox' &&
                  incremental &&
                  inserted.inserted &&
                  listEnabledFiltersForAccount(this.db, account.userId, accountId).length > 0
                ) {
                  const filters = listEnabledFiltersForAccount(this.db, account.userId, accountId)
                  const senderText = env.from
                    .map((address) => `${address.name} ${address.email}`)
                    .join(' ')
                    .toLowerCase()
                  const subjectText = (env.subject || '').toLowerCase()
                  const filter = filters.find((candidate) => {
                    const fromNeedle = candidate.fromContains.trim().toLowerCase()
                    const subjectNeedle = candidate.subjectContains.trim().toLowerCase()
                    if (!fromNeedle && !subjectNeedle) return false
                    if (fromNeedle && !senderText.includes(fromNeedle)) return false
                    if (subjectNeedle && !subjectText.includes(subjectNeedle)) return false
                    return true
                  })
                  if (filter) {
                    try {
                      let seenNow = isSeenFlags(env.flags)
                      let starredNow = hasFlag(env.flags, '\\Flagged')
                      let changedFlags = false
                      if (filter.actionMarkRead && !seenNow) {
                        await this.gateway.setSeen(creds, remote.path, env.uid, true)
                        seenNow = true
                        changedFlags = true
                      }
                      if (filter.actionStar && !starredNow) {
                        await this.gateway.setFlagged(creds, remote.path, env.uid, true)
                        starredNow = true
                        changedFlags = true
                      }
                      if (changedFlags) {
                        updateMessageFlags(
                          this.db,
                          inserted.message.id,
                          { seen: seenNow, starred: starredNow, flagged: starredNow },
                          syncedAt,
                        )
                      }
                      const targetPath = filter.actionTrash
                        ? (listFolders(this.db, accountId).find((folder) => folder.role === 'trash')?.path ??
                          'Trash')
                        : filter.actionMoveToPath
                      if (
                        targetPath &&
                        targetPath.trim() &&
                        targetPath.toLowerCase() !== remote.path.toLowerCase()
                      ) {
                        await this.gateway.moveMessage(creds, remote.path, env.uid, targetPath)
                        deleteMessageLocal(this.db, inserted.message.id)
                        filterMoved = true
                      }
                      filterMatched = true
                      this.log(
                        {
                          accountId,
                          folder: remote.path,
                          filterId: filter.id,
                          filterName: filter.name,
                          targetPath: targetPath ?? null,
                          moved: filterMoved,
                        },
                        'mail filter applied',
                      )
                    } catch (err) {
                      this.log(
                        { accountId, folder: remote.path, filterId: filter.id, err: String(err) },
                        'mail filter action failed; message left in inbox',
                      )
                      filterMatched = false
                    }
                  }
                }
                if (
                  isNotifiableFolderRole(role) &&
                  incremental &&
                  inserted.inserted &&
                  !filterMatched &&
                  !isSeenFlags(env.flags) &&
                  this.onNewMail
                ) {
                  const sender = env.from[0]
                  newMailEvents.push({
                    userId: account.userId,
                    accountId,
                    messageId: inserted.message.id,
                    senderName: sender?.name?.trim() || sender?.email || 'New mail',
                    senderEmail: sender?.email ?? '',
                    subject: env.subject || '(no subject)',
                  })
                }
              }
            } catch (err) {
              fetchError = err instanceof Error ? err.message : 'sync failed'
              folderErrors.push(`${remote.path}: ${fetchError}`)
              this.log(
                { accountId, folder: remote.path, err: fetchError },
                'mail folder sync failed',
              )
            }
          }
        }

        // Leave the folder cursor untouched on failure so the next sweep retries it.
        if (fetchError === null) {
          updateFolderSyncState(this.db, folder.id, {
            uidValidity: remote.uidValidity,
            uidNext: uidNext ?? folder.uidNext,
            unreadCount: remote.unreadCount,
            totalCount: remote.totalCount,
            lastSyncedAt: syncedAt,
          })
        }
      }

      // Prune local folders that no longer exist on the server.
      for (const [path, previous] of existingByPath) {
        if (!seenPaths.has(path)) clearFolderMessages(this.db, previous.id)
      }

      setAccountSyncState(this.db, accountId, {
        lastSyncAt: syncedAt,
        lastSyncError: folderErrors.length > 0 ? folderErrors.join('; ').slice(0, 300) : null,
      })
      this.log(
        { accountId, folders: mapped.length, folderErrors: folderErrors.length },
        'mail sync complete',
      )
      try {
        this.onSynced?.(accountId)
      } catch {
        // Prefetch scheduling must never fail a sync pass.
      }
      if (newMailEvents.length > 0 && this.onNewMail) {
        try {
          await this.onNewMail(newMailEvents)
        } catch (err) {
          this.log({ accountId, err }, 'new mail notification fan-out failed')
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Sync failed.'
      setAccountSyncState(this.db, accountId, {
        lastSyncAt: this.now(),
        lastSyncError: message.slice(0, 300),
      })
      this.log({ accountId, err: message }, 'mail sync failed')
    }
  }
}

function hasFlag(flags: readonly string[], target: string): boolean {
  const wanted = target.toLowerCase()
  return flags.some((flag) => flag.trim().toLowerCase() === wanted)
}
