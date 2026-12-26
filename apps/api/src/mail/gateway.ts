import { ImapFlow, type FetchMessageObject, type ListResponse } from 'imapflow'
import type { MailAddress } from '@mailx/core'
import { parseRawMail } from './parse.ts'
import type { AccountCredentials, MailGateway, RemoteEnvelope, RemoteFolder } from './types.ts'

function clientFor(account: AccountCredentials): ImapFlow {
  return new ImapFlow({
    host: account.imapHost,
    port: account.imapPort,
    secure: account.imapSecure,
    auth: { user: account.username, pass: account.password },
    logger: false,
    connectionTimeout: 20_000,
    greetingTimeout: 15_000,
    socketTimeout: 90_000,
    tls: { rejectUnauthorized: true },
  })
}

async function withClient<T>(account: AccountCredentials, fn: (client: ImapFlow) => Promise<T>): Promise<T> {
  const client = clientFor(account)
  let connected = false
  try {
    await client.connect()
    connected = true
    return await fn(client)
  } finally {
    if (connected) {
      try {
        await client.logout()
      } catch {
        // Connection may already be gone; nothing useful to do here.
      }
    }
  }
}

function isTransient(err: unknown): boolean {
  const message = (err instanceof Error ? err.message : String(err)).toLowerCase()
  return (
    message.includes('unexpected close') ||
    message.includes('connection closed') ||
    message.includes('econnreset') ||
    message.includes('socket') ||
    message.includes('timeout')
  )
}

/** Zoho occasionally closes an idle/fresh connection; retry once on transport errors. */
async function retryTransient<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (err) {
    if (!isTransient(err)) throw err
    return fn()
  }
}

function num(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'bigint') return Number(value)
  return null
}

/** imapflow envelope address objects → contract `{name,email}[]`. */
function envelopeAddresses(field: unknown): MailAddress[] {
  if (!Array.isArray(field)) return []
  const out: MailAddress[] = []
  for (const item of field) {
    const record = item as { name?: unknown; address?: unknown; group?: unknown }
    if (Array.isArray(record.group)) {
      out.push(...envelopeAddresses(record.group))
      continue
    }
    const address = record.address
    if (typeof address !== 'string' || !address.trim()) continue
    out.push({
      name: typeof record.name === 'string' ? record.name.slice(0, 200) : '',
      email: address.trim().toLowerCase().slice(0, 320),
    })
  }
  return out
}

function mapEnvelope(msg: FetchMessageObject): RemoteEnvelope {
  const env = msg.envelope
  const from = envelopeAddresses(env?.from)
  const to = envelopeAddresses(env?.to)
  const cc = envelopeAddresses(env?.cc)
  const internalDate = msg.internalDate
  const internalDateMs =
    internalDate instanceof Date
      ? internalDate.getTime()
      : typeof internalDate === 'string'
        ? new Date(internalDate).getTime()
        : null
  const envDate = env?.date ? new Date(env.date as unknown as string | Date).getTime() : null
  const subject = typeof env?.subject === 'string' ? env.subject : ''
  return {
    uid: msg.uid,
    flags: [...(msg.flags ?? [])].map(String),
    sizeBytes: typeof msg.size === 'number' ? msg.size : 0,
    internalDateMs: internalDateMs !== null && Number.isFinite(internalDateMs) ? internalDateMs : null,
    messageId: env?.messageId ?? null,
    inReplyTo: env?.inReplyTo ?? null,
    subject,
    from,
    to,
    cc,
    dateMs: envDate !== null && Number.isFinite(envDate) ? envDate : null,
  }
}

/**
 * Production IMAP gateway (Zoho Mail over `imapflow`).
 *
 * Deliberately avoids IMAP `SEARCH` (Zoho throttles repeated searches): folder
 * counters come from `STATUS`, envelopes from UID ranges derived from
 * `UIDNEXT`/`UIDVALIDITY`, and bodies use `BODY.PEEK[]` so reading a message
 * never sets `\\Seen`.
 */
export class ImapflowGateway implements MailGateway {
  async verifyLogin(account: AccountCredentials): Promise<void> {
    await retryTransient(() => withClient(account, async () => undefined))
  }

  async listFolders(account: AccountCredentials): Promise<RemoteFolder[]> {
    return retryTransient(() => this.listFoldersOnce(account))
  }

  private async listFoldersOnce(account: AccountCredentials): Promise<RemoteFolder[]> {
    return withClient(account, async (client) => {
      const mailboxes = await client.list()
      const folders: RemoteFolder[] = []
      for (const mailbox of mailboxes as ListResponse[]) {
        if ((mailbox.flags ?? new Set()).has('\\Noselect')) continue
        let status: Record<string, unknown> = {}
        try {
          status = (await client.status(mailbox.path, {
            messages: true,
            unseen: true,
            uidNext: true,
            uidValidity: true,
          })) as unknown as Record<string, unknown>
        } catch {
          // A mailbox that refuses STATUS still syncs with unknown counters.
        }
        folders.push({
          path: mailbox.path,
          name: mailbox.name || mailbox.path,
          delimiter: mailbox.delimiter ?? '/',
          specialUse: mailbox.specialUse ? String(mailbox.specialUse) : null,
          uidValidity: num(status.uidValidity),
          uidNext: num(status.uidNext),
          totalCount: num(status.messages) ?? 0,
          unreadCount: num(status.unseen) ?? 0,
        })
      }
      return folders
    })
  }

  async fetchEnvelopes(
    account: AccountCredentials,
    path: string,
    fromUid: number,
    toUid: number,
  ): Promise<RemoteEnvelope[]> {
    if (toUid < fromUid) return []
    return retryTransient(() => this.fetchEnvelopesOnce(account, path, fromUid, toUid))
  }

  private async fetchEnvelopesOnce(
    account: AccountCredentials,
    path: string,
    fromUid: number,
    toUid: number,
  ): Promise<RemoteEnvelope[]> {
    return withClient(account, async (client) => {
      const lock = await client.getMailboxLock(path, { readOnly: true })
      try {
        const out: RemoteEnvelope[] = []
        const query = {
          uid: true,
          envelope: true,
          flags: true,
          internalDate: true,
          size: true,
        } as const
        for await (const msg of client.fetch(`${fromUid}:${toUid}`, query, { uid: true })) {
          out.push(mapEnvelope(msg))
        }
        return out
      } finally {
        lock.release()
      }
    })
  }

  async fetchBody(account: AccountCredentials, path: string, uid: number) {
    return retryTransient(() => this.fetchBodyOnce(account, path, uid))
  }

  private async fetchBodyOnce(account: AccountCredentials, path: string, uid: number) {
    return withClient(account, async (client) => {
      const lock = await client.getMailboxLock(path, { readOnly: true })
      try {
        const msg = await client.fetchOne(String(uid), { source: true }, { uid: true })
        if (!msg || typeof msg === 'boolean') return null
        const source = (msg as { source?: unknown }).source
        if (!Buffer.isBuffer(source)) return null
        return parseRawMail(source)
      } finally {
        lock.release()
      }
    })
  }

  async setSeen(account: AccountCredentials, path: string, uid: number, seen: boolean): Promise<void> {
    await retryTransient(() => this.setSeenOnce(account, path, uid, seen))
  }

  private async setSeenOnce(
    account: AccountCredentials,
    path: string,
    uid: number,
    seen: boolean,
  ): Promise<void> {
    await withClient(account, async (client) => {
      const lock = await client.getMailboxLock(path)
      try {
        if (seen) await client.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true })
        else await client.messageFlagsRemove(String(uid), ['\\Seen'], { uid: true })
      } finally {
        lock.release()
      }
    })
  }
}

export type { MailAddress }
