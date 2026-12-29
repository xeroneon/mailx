import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  bootstrap,
  createAccount,
  createUser,
  getAccount,
  getFolderById,
  getMessageById,
  insertMessage,
  openDatabase,
  upsertFolder,
  type Db,
} from '@mailx/db'
import { loadConfig } from '../src/config.ts'
import { MessageBodyService } from '../src/mail/body-cache.ts'
import type { AccountCredentials, MailGateway, RemoteBody } from '../src/mail/types.ts'

class PrefetchGateway {
  bodies: Record<string, RemoteBody | null> = {}
  bodyFetches: string[] = []
  batchCalls: number[] = []
  delayMs = 0

  async fetchBody(_account: AccountCredentials, path: string, uid: number): Promise<RemoteBody | null> {
    this.bodyFetches.push(`${path}:${uid}`)
    if (this.delayMs > 0) await new Promise((resolve) => setTimeout(resolve, this.delayMs))
    return this.bodies[`${path}:${uid}`] ?? null
  }

  async fetchBodies(_account: AccountCredentials, path: string, uids: number[]) {
    this.batchCalls.push(uids.length)
    return uids.map((uid) => {
      const body = this.bodies[`${path}:${uid}`] ?? null
      if (body) this.bodyFetches.push(`${path}:${uid}`)
      return { uid, body }
    })
  }
}

function body(text: string): RemoteBody {
  return { text, html: null, attachments: [], snippetSource: text }
}

describe('MessageBodyService', () => {
  let dir: string
  let db: Db
  let gateway: PrefetchGateway
  let service: MessageBodyService
  let accountId: string
  let inboxId: string
  let notificationId: string

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'mailx-body-cache-'))
    db = openDatabase(join(dir, 'mailx.db'))
    bootstrap(db)
    createUser(db, {
      id: 'usr_1',
      email: 'user@example.com',
      displayName: 'User',
      passwordHash: 'x',
      createdAt: 1,
    })
    createAccount(db, {
      id: 'acc_1',
      userId: 'usr_1',
      email: 'user@example.com',
      displayName: 'User',
      imapHost: 'imap.example.com',
      imapPort: 993,
      imapSecure: true,
      smtpHost: 'smtp.example.com',
      smtpPort: 587,
      smtpSecure: false,
      username: 'user@example.com',
      password: 'secret',
      now: 1,
    })
    inboxId = 'fld_inbox'
    notificationId = 'fld_notify'
    upsertFolder(db, {
      id: inboxId,
      accountId: 'acc_1',
      name: 'INBOX',
      path: 'INBOX',
      role: 'inbox',
      now: 1,
    })
    upsertFolder(db, {
      id: notificationId,
      accountId: 'acc_1',
      name: 'Notification',
      path: 'Notification',
      role: 'notification',
      now: 1,
    })
    const base = {
      accountId: 'acc_1',
      from: [{ name: 'Sender', email: 'sender@example.com' }],
      to: [{ name: 'User', email: 'user@example.com' }],
      now: 1,
    }
    insertMessage(db, {
      ...base,
      id: 'msg_old_inbox',
      folderId: inboxId,
      uid: 1,
      subject: 'Old inbox',
      dateMs: 1000,
    })
    insertMessage(db, {
      ...base,
      id: 'msg_new_inbox',
      folderId: inboxId,
      uid: 2,
      subject: 'New inbox',
      dateMs: 3000,
    })
    insertMessage(db, {
      ...base,
      id: 'msg_notify',
      folderId: notificationId,
      uid: 1,
      subject: 'Notification',
      dateMs: 5000,
    })
    gateway = new PrefetchGateway()
    gateway.bodies['INBOX:1'] = body('old inbox body')
    gateway.bodies['INBOX:2'] = body('new inbox body')
    gateway.bodies['Notification:1'] = body('notification body')
    accountId = 'acc_1'
    service = new MessageBodyService({
      db,
      config: loadConfig({ MAILX_DATA_DIR: dir, MAILX_BODY_PREFETCH_LIMIT: '10' }),
      gateway: gateway as unknown as MailGateway,
      now: () => 5000,
    })
  })

  afterEach(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })

  it('prefetches inbox-first recent bodies in batches and caches them', async () => {
    service.prefetchAccount(accountId)
    await service.idle()
    // One batch over the single inbox folder (2 messages), then the notification folder.
    expect(gateway.batchCalls).toEqual([2, 1])
    expect(getMessageById(db, 'msg_new_inbox')?.fetchedBodyAt).toBe(5000)
    expect(getMessageById(db, 'msg_new_inbox')?.bodyText).toBe('new inbox body')
    expect(getMessageById(db, 'msg_old_inbox')?.bodyText).toBe('old inbox body')
    expect(getMessageById(db, 'msg_notify')?.bodyText).toBe('notification body')
  })

  it('dedupes concurrent on-demand opens for the same message', async () => {
    gateway.delayMs = 20
    const message = getMessageById(db, 'msg_new_inbox')!
    const account = getAccount(db, accountId)!
    const folder = getFolderById(db, inboxId)!
    const [a, b] = await Promise.all([
      service.ensureDetail(message, account as never, folder as never),
      service.ensureDetail(message, account as never, folder as never),
    ])
    expect(gateway.bodyFetches.filter((entry) => entry === 'INBOX:2')).toHaveLength(1)
    expect(a?.bodyText).toBe('new inbox body')
    expect(b?.bodyText).toBe('new inbox body')
    expect(getMessageById(db, 'msg_new_inbox')?.fetchedBodyAt).toBe(5000)
  })
})
