import { ImapFlow, type FetchMessageObject, type ListResponse } from 'imapflow'
import type { MailAddress } from '@mailx/core'
import { parseRawMail } from './parse.ts'
import type { AccountCredentials, MailGateway, RemoteBody, RemoteEnvelope, RemoteFolder } from './types.ts'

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

function parseReferencesHeader(headers: unknown): string[] {
  if (!Buffer.isBuffer(headers)) return []
  const unfolded = headers
    .toString('utf8')
    .replace(/\r?\n[ \t]+/g, ' ')
    .split(/\r?\n/)
    .filter((line) => /^references:/i.test(line))
    .map((line) => line.replace(/^references:/i, '').trim())
    .join(' ')
  return unfolded
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.startsWith('<') && token.endsWith('>'))
    .slice(0, 50)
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
    references: parseReferencesHeader((msg as { headers?: unknown }).headers),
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

  async createFolder(account: AccountCredentials, path: string): Promise<void> {
    await retryTransient(() =>
      withClient(account, async (client) => {
        await client.mailboxCreate(path)
      }),
    )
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
          headers: ['references'],
        }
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

  async fetchBodies(
    account: AccountCredentials,
    path: string,
    uids: number[],
  ): Promise<Array<{ uid: number; body: RemoteBody | null }>> {
    if (uids.length === 0) return []
    return retryTransient(() => this.fetchBodiesOnce(account, path, uids))
  }

  private async fetchBodiesOnce(
    account: AccountCredentials,
    path: string,
    uids: number[],
  ): Promise<Array<{ uid: number; body: RemoteBody | null }>> {
    return withClient(account, async (client) => {
      const lock = await client.getMailboxLock(path, { readOnly: true })
      try {
        const found = new Map<number, RemoteBody>()
        for await (const msg of client.fetch(
          uids.join(','),
          { uid: true, source: true },
          { uid: true },
        )) {
          const source = (msg as { source?: unknown }).source
          const uid = typeof (msg as { uid?: unknown }).uid === 'number' ? (msg as { uid: number }).uid : null
          if (uid === null || !Buffer.isBuffer(source)) continue
          try {
            found.set(uid, await parseRawMail(source))
          } catch {
            // Skip a malformed message; the on-demand route can retry it later.
          }
        }
        return uids.map((uid) => ({ uid, body: found.get(uid) ?? null }))
      } finally {
        lock.release()
      }
    })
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

  async appendMessage(
    account: AccountCredentials,
    path: string,
    raw: Buffer,
    flags: string[] = [],
  ): Promise<{ uid: number | null }> {
    return retryTransient(() => this.appendMessageOnce(account, path, raw, flags))
  }

  private async appendMessageOnce(
    account: AccountCredentials,
    path: string,
    raw: Buffer,
    flags: string[],
  ): Promise<{ uid: number | null }> {
    return withClient(account, async (client) => {
      const result = await client.append(path, raw, flags)
      if (!result || typeof result !== 'object') return { uid: null }
      const uid = typeof result.uid === 'number' ? result.uid : null
      return { uid }
    })
  }

  async deleteMessages(account: AccountCredentials, path: string, uids: number[]): Promise<void> {
    if (uids.length === 0) return
    await retryTransient(() => this.deleteMessagesOnce(account, path, uids))
  }

  async setFlagged(account: AccountCredentials, path: string, uid: number, flagged: boolean): Promise<void> {
    await retryTransient(() => this.setFlaggedOnce(account, path, uid, flagged))
  }

  private async setFlaggedOnce(
    account: AccountCredentials,
    path: string,
    uid: number,
    flagged: boolean,
  ): Promise<void> {
    await withClient(account, async (client) => {
      const lock = await client.getMailboxLock(path)
      try {
        if (flagged) await client.messageFlagsAdd(String(uid), ['\\Flagged'], { uid: true })
        else await client.messageFlagsRemove(String(uid), ['\\Flagged'], { uid: true })
      } finally {
        lock.release()
      }
    })
  }

  async moveMessage(
    account: AccountCredentials,
    path: string,
    uid: number,
    destinationPath: string,
  ): Promise<void> {
    await retryTransient(() => this.moveMessageOnce(account, path, uid, destinationPath))
  }

  private async moveMessageOnce(
    account: AccountCredentials,
    path: string,
    uid: number,
    destinationPath: string,
  ): Promise<void> {
    await withClient(account, async (client) => {
      const lock = await client.getMailboxLock(path)
      try {
        await client.messageMove(String(uid), destinationPath, { uid: true })
      } finally {
        lock.release()
      }
    })
  }

  private async deleteMessagesOnce(
    account: AccountCredentials,
    path: string,
    uids: number[],
  ): Promise<void> {
    await withClient(account, async (client) => {
      const lock = await client.getMailboxLock(path)
      try {
        for (const uid of uids) {
          await client.messageDelete(String(uid), { uid: true })
        }
      } finally {
        lock.release()
      }
    })
  }
}

export type { MailAddress }
