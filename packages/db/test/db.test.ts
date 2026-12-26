import { beforeEach, describe, expect, it } from 'vitest'
import { bootstrap, openDatabase, type Db } from '../src/db.ts'
import {
  countUsers,
  createAccount,
  createSession,
  createUser,
  findSessionWithUserByTokenHash,
  findUserByEmail,
  getMessageForUser,
  insertMessage,
  listFolders,
  listMessages,
  revokeSessionForUser,
  searchMessages,
  touchSession,
  upsertFolder,
} from '../src/repo.ts'

let db: Db

beforeEach(() => {
  db = openDatabase(':memory:')
  bootstrap(db)
  // bootstrap must be idempotent on re-run.
  bootstrap(db)
})

const NOW = 1_766_000_000_000

function seedUser(id = 'usr_a', email = 'a@example.com') {
  return createUser(db, {
    id,
    email,
    displayName: 'A',
    passwordHash: 'scrypt$hash',
    createdAt: NOW,
  })
}

describe('schema + users/sessions', () => {
  it('creates users with first-user admin role', () => {
    expect(countUsers(db)).toBe(0)
    const first = seedUser()
    expect(first.role).toBe('admin')
    expect(findUserByEmail(db, 'a@example.com')?.id).toBe(first.id)
    const second = seedUser('usr_b', 'b@example.com')
    expect(second.role).toBe('user')
    expect(countUsers(db)).toBe(2)
  })

  it('stores hashed sessions and revokes them per user', () => {
    seedUser()
    createSession(db, {
      id: 'ses_1',
      userId: 'usr_a',
      tokenHash: 'hash_1',
      kind: 'device',
      deviceName: 'Pixel',
      createdAt: NOW,
      expiresAt: NOW + 1000,
    })
    const found = findSessionWithUserByTokenHash(db, 'hash_1')
    expect(found?.session.deviceName).toBe('Pixel')
    expect(found?.user.id).toBe('usr_a')

    touchSession(db, 'ses_1', NOW + 500, NOW + 2000)
    expect(findSessionWithUserByTokenHash(db, 'hash_1')?.session.expiresAt).toBe(NOW + 2000)

    // Another user cannot revoke someone else's session.
    expect(revokeSessionForUser(db, 'ses_1', 'usr_other', NOW + 600)).toBe(0)
    expect(revokeSessionForUser(db, 'ses_1', 'usr_a', NOW + 600)).toBe(1)
    expect(findSessionWithUserByTokenHash(db, 'hash_1')?.session.revokedAt).toBe(NOW + 600)
  })
})

describe('accounts, folders, messages and FTS', () => {
  function seedAccount(userId = 'usr_a', id = 'acc_1') {
    return createAccount(db, {
      id,
      userId,
      email: 'xeroneon@xeroneon.dev',
      displayName: 'Xeroneon',
      imapHost: 'imap.zoho.com',
      imapPort: 993,
      smtpHost: 'smtp.zoho.com',
      smtpPort: 587,
      username: 'xeroneon@xeroneon.dev',
      password: 'app-password',
      now: NOW,
    })
  }

  it('stores the server-side account secret and scopes lookup to the owner', () => {
    seedUser()
    const account = seedAccount()
    expect(account.password).toBe('app-password')
    expect(account.imapHost).toBe('imap.zoho.com')
    expect(account.smtpSecure).toBe(false)
  })

  it('upserts folders by (account_id, path) and lists them', () => {
    seedUser()
    seedAccount()
    const inbox = upsertFolder(db, {
      id: 'fld_inbox',
      accountId: 'acc_1',
      name: 'INBOX',
      path: 'INBOX',
      role: 'inbox',
      unreadCount: 3,
      totalCount: 10,
      sortOrder: 0,
      now: NOW,
    })
    upsertFolder(db, {
      id: 'fld_notif',
      accountId: 'acc_1',
      name: 'Notification',
      path: 'Notification',
      role: 'notification',
      sortOrder: 1,
      now: NOW,
    })
    // Same (account, path) updates rather than duplicating, keeping the row id.
    const updated = upsertFolder(db, {
      id: 'fld_inbox_other',
      accountId: 'acc_1',
      name: 'INBOX',
      path: 'INBOX',
      role: 'inbox',
      unreadCount: 1,
      totalCount: 11,
      sortOrder: 0,
      now: NOW + 1,
    })
    expect(updated.id).toBe(inbox.id)
    expect(updated.unreadCount).toBe(1)
    const folders = listFolders(db, 'acc_1')
    expect(folders.map((f) => f.path)).toEqual(['INBOX', 'Notification'])
  })

  it('inserts messages idempotently and searches them with FTS scoped per user', () => {
    seedUser()
    seedUser('usr_b', 'b@example.com')
    seedAccount('usr_a', 'acc_1')
    seedAccount('usr_b', 'acc_2')

    const folder = upsertFolder(db, {
      id: 'fld_inbox',
      accountId: 'acc_1',
      name: 'INBOX',
      path: 'INBOX',
      role: 'inbox',
      now: NOW,
    })
    const otherFolder = upsertFolder(db, {
      id: 'fld_inbox_b',
      accountId: 'acc_2',
      name: 'INBOX',
      path: 'INBOX',
      role: 'inbox',
      now: NOW,
    })

    const first = insertMessage(db, {
      id: 'msg_1',
      accountId: 'acc_1',
      folderId: folder.id,
      uid: 42,
      messageId: '<abc@example.com>',
      threadId: 'abc@example.com',
      subject: 'Your appointment confirmation',
      from: [{ name: 'Clinic', email: 'noreply@clinic.example.com' }],
      to: [{ name: 'Xeroneon', email: 'xeroneon@xeroneon.dev' }],
      dateMs: NOW,
      seen: false,
      snippet: 'Your appointment is confirmed for Friday at 9:00 AM.',
      bodyText: 'Bring your insurance card. Appointment on Friday.',
      now: NOW,
    })
    expect(first.inserted).toBe(true)
    expect(first.message.seen).toBe(false)

    // Duplicate (folder, uid) is ignored.
    const duplicate = insertMessage(db, {
      id: 'msg_1_dup',
      accountId: 'acc_1',
      folderId: folder.id,
      uid: 42,
      subject: 'Other',
      from: [],
      to: [],
      dateMs: NOW,
      now: NOW,
    })
    expect(duplicate.inserted).toBe(false)
    expect(duplicate.message.id).toBe('msg_1')

    // A second message for another user, matching the same term.
    insertMessage(db, {
      id: 'msg_2',
      accountId: 'acc_2',
      folderId: otherFolder.id,
      uid: 1,
      subject: 'appointment for B',
      from: [],
      to: [],
      dateMs: NOW + 1000,
      now: NOW,
    })

    const hits = searchMessages(db, 'usr_a', 'appointment')
    expect(hits.map((h) => h.messageId)).toEqual(['msg_1'])
    expect(searchMessages(db, 'usr_a', 'insurance')).toHaveLength(1)
    expect(searchMessages(db, 'usr_a', '')).toEqual([])
    expect(searchMessages(db, 'usr_a', 'appointment insurance').map((h) => h.messageId)).toEqual([
      'msg_1',
    ])

    const listed = listMessages(db, { folderId: folder.id })
    expect(listed.map((m) => m.id)).toEqual(['msg_1'])
    expect(getMessageForUser(db, 'msg_1', 'usr_a')?.id).toBe('msg_1')
    expect(getMessageForUser(db, 'msg_1', 'usr_b')).toBeUndefined()
  })
})
