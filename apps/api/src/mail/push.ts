import { newId } from '@mailx/core'
import {
  claimPushDelivery,
  getNotificationPrefs,
  listPushEndpoints,
  markPushDelivery,
  type Db,
  type NotificationPrefs,
  type PushEndpoint,
} from '@mailx/db'

export type NewMailEvent = {
  userId: string
  accountId: string
  messageId: string
  senderName: string
  senderEmail: string
  subject: string
}

export type PushPayload = {
  title: string
  message: string
  messageId: string
  accountId: string
  url: string
}

export type SnoozePushEvent = {
  userId: string
  accountId: string
  jobId: string
  messageId: string
  subject: string
  error?: string
}

export type PushFetch = (
  input: string,
  init?: {
    method?: string
    headers?: Record<string, string>
    body?: string
    signal?: AbortSignal
  },
) => Promise<{ ok: boolean; status: number }>

export type PushNotifierOptions = {
  db: Db
  timeoutMs: number
  publicUrl: string
  timeZone: string
  fetchImpl?: PushFetch
  now?: () => number
  log?: (fields: Record<string, unknown>, message: string) => void
}

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/

function parseMinutes(value: string): number | null {
  const match = TIME_RE.exec(value)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

function asciiHeader(value: string): string {
  return value.replace(/[^\x20-\x7e]/g, '?').replace(/[\r\n]+/g, ' ').slice(0, 180)
}

/** Current minute-of-day (0..1439) in the configured IANA timezone. */
export function minutesInTimeZone(nowMs: number, timeZone: string): number {
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
    const parts = formatter.formatToParts(new Date(nowMs))
    const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? '0')
    const minute = Number(parts.find((part) => part.type === 'minute')?.value ?? '0')
    return (Number.isFinite(hour) ? hour : 0) * 60 + (Number.isFinite(minute) ? minute : 0)
  } catch {
    const date = new Date(nowMs)
    return date.getUTCHours() * 60 + date.getUTCMinutes()
  }
}

/** True when `nowMs` falls inside the quiet window; windows may wrap midnight. */
export function isQuietNow(
  prefs: Pick<NotificationPrefs, 'quietStart' | 'quietEnd'>,
  nowMs: number,
  timeZone: string,
): boolean {
  const start = parseMinutes(prefs.quietStart)
  const end = parseMinutes(prefs.quietEnd)
  if (start === null || end === null || start === end) return false
  const current = minutesInTimeZone(nowMs, timeZone)
  if (start < end) return current >= start && current < end
  return current >= start || current < end
}

function selfAddresses(userId: string, db: Db, accountId: string): Set<string> {
  const rows = db
    .prepare('SELECT email, username FROM accounts WHERE user_id = ? AND id = ?')
    .all(userId, accountId) as Array<{ email: string; username: string }>
  const values = new Set<string>()
  for (const row of rows) {
    if (row.email) values.add(row.email.toLowerCase())
    if (row.username) values.add(row.username.toLowerCase())
  }
  return values
}

/**
 * UnifiedPush fan-out over the self-hosted ntfy gateway (docs/PLAN.md D7).
 * The ntfy Android distributor hands us an endpoint URL per app instance; we
 * publish JSON payloads to each endpoint and dedupe with push_deliveries.
 */
export class PushNotifier {
  private readonly db: Db
  private readonly timeoutMs: number
  private readonly publicUrl: string
  readonly timeZone: string
  private readonly fetchImpl: PushFetch
  private readonly now: () => number
  private readonly log: (fields: Record<string, unknown>, message: string) => void

  constructor(opts: PushNotifierOptions) {
    this.db = opts.db
    this.timeoutMs = Math.max(500, opts.timeoutMs)
    this.publicUrl = opts.publicUrl.replace(/\/+$/, '')
    this.timeZone = opts.timeZone
    this.fetchImpl =
      opts.fetchImpl ??
      ((input, init) => fetch(input, init) as unknown as Promise<{ ok: boolean; status: number }>)
    this.now = opts.now ?? (() => Date.now())
    this.log = opts.log ?? (() => undefined)
  }

  /** Fan out notifications for newly-synced unseen inbox messages. */
  async notifyNewMail(events: NewMailEvent[]): Promise<{ sent: number; skipped: number; failed: number }> {
    let sent = 0
    let skipped = 0
    let failed = 0
    const ts = this.now()
    for (const event of events) {
      const prefs = getNotificationPrefs(this.db, event.userId)
      if (!prefs.enabled) {
        skipped += 1
        continue
      }
      if (isQuietNow(prefs, ts, this.timeZone)) {
        skipped += 1
        this.log({ event: event.messageId, userId: event.userId }, 'push skipped during quiet hours')
        continue
      }
      const self = selfAddresses(event.userId, this.db, event.accountId)
      if (self.has(event.senderEmail.toLowerCase())) {
        skipped += 1
        continue
      }
      const endpoints = listPushEndpoints(this.db, event.userId)
      if (endpoints.length === 0) {
        skipped += 1
        continue
      }
      const title = event.senderName || event.senderEmail || 'New mail'
      const payload: PushPayload = {
        title,
        message: event.subject || '(no subject)',
        messageId: event.messageId,
        accountId: event.accountId,
        url: `${this.publicUrl}/?message=${encodeURIComponent(event.messageId)}`,
      }
      for (const endpoint of endpoints) {
        const deliveryId = newId('dlv')
        if (
          !claimPushDelivery(this.db, {
            id: deliveryId,
            userId: event.userId,
            endpointId: endpoint.id,
            messageId: event.messageId,
            sentAt: ts,
          })
        ) {
          skipped += 1
          continue
        }
        const ok = await this.post(endpoint, payload, {
          title: asciiHeader(`MailX · ${title}`),
          tags: 'email',
        })
        markPushDelivery(this.db, deliveryId, ok)
        if (ok) sent += 1
        else failed += 1
      }
    }
    return { sent, skipped, failed }
  }

  /** Deliver a test push to every registered endpoint (ignores quiet hours). */
  async sendTest(userId: string): Promise<{ sent: number; failed: number }> {
    const endpoints = listPushEndpoints(this.db, userId)
    const payload: PushPayload = {
      title: 'MailX test notification',
      message: 'Push notifications are working.',
      messageId: '',
      accountId: '',
      url: this.publicUrl,
    }
    let sent = 0
    let failed = 0
    for (const endpoint of endpoints) {
      const ok = await this.post(endpoint, payload, {
        title: asciiHeader('MailX · Test notification'),
        tags: 'email,white_check_mark',
      })
      if (ok) sent += 1
      else failed += 1
    }
    return { sent, failed }
  }

  /**
   * Tell the user a snoozed message came back (M9). Respects the global push
   * toggle but bypasses quiet hours because the user chose this time.
   */
  async notifySnoozeReturned(event: SnoozePushEvent): Promise<{ sent: number; failed: number }> {
    const prefs = getNotificationPrefs(this.db, event.userId)
    if (!prefs.enabled) return { sent: 0, failed: 0 }
    const endpoints = listPushEndpoints(this.db, event.userId)
    if (endpoints.length === 0) return { sent: 0, failed: 0 }
    const subject = event.subject || 'Snoozed message'
    const payload: PushPayload = {
      title: 'Snoozed mail returned',
      message: subject,
      messageId: event.messageId,
      accountId: event.accountId,
      url: event.messageId
        ? `${this.publicUrl}/?message=${encodeURIComponent(event.messageId)}`
        : this.publicUrl,
    }
    return this.fanoutSnooze(event, endpoints, payload, {
      key: `snooze-return:${event.jobId}`,
      title: 'MailX · Snoozed mail returned',
      tags: 'alarm_clock,email',
    })
  }

  /** Alert once when a snooze could not be restored after the retry cap. */
  async notifySnoozeFailed(event: SnoozePushEvent): Promise<{ sent: number; failed: number }> {
    const prefs = getNotificationPrefs(this.db, event.userId)
    if (!prefs.enabled) return { sent: 0, failed: 0 }
    const endpoints = listPushEndpoints(this.db, event.userId)
    if (endpoints.length === 0) return { sent: 0, failed: 0 }
    const subject = event.subject || 'A snoozed message'
    const reason = event.error?.slice(0, 120) || 'unknown error'
    const payload: PushPayload = {
      title: 'Snooze return failed',
      message: `${subject} — ${reason}`,
      messageId: '',
      accountId: event.accountId,
      url: this.publicUrl,
    }
    return this.fanoutSnooze(event, endpoints, payload, {
      key: `snooze-fail:${event.jobId}`,
      title: 'MailX · Snooze return failed',
      tags: 'warning,email',
    })
  }

  private async fanoutSnooze(
    event: SnoozePushEvent,
    endpoints: PushEndpoint[],
    payload: PushPayload,
    extraHeaders: { key: string; title: string; tags: string },
  ): Promise<{ sent: number; failed: number }> {
    const ts = this.now()
    let sent = 0
    let failed = 0
    for (const endpoint of endpoints) {
      const deliveryId = newId('dlv')
      if (
        !claimPushDelivery(this.db, {
          id: deliveryId,
          userId: event.userId,
          endpointId: endpoint.id,
          messageId: extraHeaders.key,
          sentAt: ts,
        })
      ) {
        continue
      }
      const ok = await this.post(endpoint, payload, {
        title: asciiHeader(extraHeaders.title),
        tags: extraHeaders.tags,
      })
      markPushDelivery(this.db, deliveryId, ok)
      if (ok) sent += 1
      else failed += 1
    }
    return { sent, failed }
  }

  private async post(
    endpoint: PushEndpoint,
    payload: PushPayload,
    extraHeaders: { title: string; tags: string },
  ): Promise<boolean> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.timeoutMs)
    try {
      const res = await this.fetchImpl(endpoint.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Title': extraHeaders.title,
          'X-Tags': extraHeaders.tags,
          'X-Priority': '3',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      })
      if (!res.ok) {
        this.log({ endpointId: endpoint.id, status: res.status }, 'push endpoint rejected delivery')
      }
      return res.ok
    } catch (err) {
      this.log({ endpointId: endpoint.id, err }, 'push endpoint delivery failed')
      return false
    } finally {
      clearTimeout(timer)
    }
  }
}
