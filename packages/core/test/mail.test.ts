import { describe, expect, it } from 'vitest'
import {
  ZOHO_MAIL,
  compareFolders,
  folderRole,
  formatAddress,
  isSeenFlags,
  normalizeSubject,
  parseAddressList,
  replySubject,
  snippetOf,
  threadRootKey,
} from '../src/mail.ts'

describe('folderRole (Zoho folders)', () => {
  it('maps the live Zoho folder names', () => {
    expect(folderRole('INBOX')).toBe('inbox')
    expect(folderRole('Notification')).toBe('notification')
    expect(folderRole('Newsletter')).toBe('newsletter')
    expect(folderRole('Spam')).toBe('spam')
    expect(folderRole('Archive')).toBe('archive')
    expect(folderRole('Snoozed')).toBe('snooze')
    expect(folderRole('Sent')).toBe('sent')
    expect(folderRole('Drafts')).toBe('drafts')
    expect(folderRole('Templates')).toBe('templates')
    expect(folderRole('Trash')).toBe('trash')
  })

  it('prefers the SPECIAL-USE flag and resolves nested names by last segment', () => {
    expect(folderRole('Whatever', '\\Drafts')).toBe('drafts')
    expect(folderRole('INBOX/Notification')).toBe('notification')
    expect(folderRole('Personal/Archive')).toBe('archive')
    expect(folderRole('Random folder')).toBe('other')
    expect(folderRole('')).toBe('other')
  })

  it('sorts inbox, filtered folders, sent, then trash before other folders', () => {
    const folders = [
      { role: folderRole('Misc'), name: 'Misc' },
      { role: folderRole('Trash'), name: 'Trash' },
      { role: folderRole('Newsletter'), name: 'Newsletter' },
      { role: folderRole('Notification'), name: 'Notification' },
      { role: folderRole('INBOX'), name: 'INBOX' },
      { role: folderRole('Sent'), name: 'Sent' },
    ]
    expect(folders.sort(compareFolders).map((f) => f.name)).toEqual([
      'INBOX',
      'Notification',
      'Newsletter',
      'Sent',
      'Trash',
      'Misc',
    ])
  })
})

describe('subject helpers', () => {
  it('normalizes reply/forward prefixes', () => {
    expect(normalizeSubject('Re: Fwd: Re[2]:  Hello   world ')).toBe('Hello world')
    expect(normalizeSubject('Fw(3): Invoice 42')).toBe('Invoice 42')
    expect(normalizeSubject('Plain subject')).toBe('Plain subject')
    expect(normalizeSubject('Re:Re: A')).toBe('A')
  })

  it('never stacks Re:', () => {
    expect(replySubject('Re: Hello')).toBe('Re: Hello')
    expect(replySubject('Hello')).toBe('Re: Hello')
    expect(replySubject('')).toBe('Re:')
  })
})

describe('threadRootKey', () => {
  it('uses the first References id, then In-Reply-To, then Message-ID', () => {
    expect(
      threadRootKey({
        messageId: '<3@x>',
        references: '<1@x> <2@x>',
        inReplyTo: '<2@x>',
      }),
    ).toBe('1@x')
    expect(threadRootKey({ messageId: '<3@x>', inReplyTo: '<2@x>' })).toBe('2@x')
    expect(threadRootKey({ messageId: '<3@x>' })).toBe('3@x')
    expect(threadRootKey({ messageId: '  <3@X>  ' })).toBe('3@x')
    expect(threadRootKey({ messageId: null, references: [] })).toBeNull()
  })
})

describe('parseAddressList', () => {
  it('parses named, quoted, bare and parenthesised addresses', () => {
    expect(parseAddressList('Xeroneon <Xeroneon@Xeroneon.dev>, "Doe, Jane" <jane@x.com>')).toEqual([
      { name: 'Xeroneon', email: 'xeroneon@xeroneon.dev' },
      { name: 'Doe, Jane', email: 'jane@x.com' },
    ])
    expect(parseAddressList('bob@example.com')).toEqual([{ name: '', email: 'bob@example.com' }])
    expect(parseAddressList('Bob Smith (bob@example.com)')).toEqual([
      { name: 'Bob Smith', email: 'bob@example.com' },
    ])
  })

  it('drops malformed entries and skips empty input', () => {
    expect(parseAddressList('')).toEqual([])
    expect(parseAddressList('not an email, ok@x.com')).toEqual([{ name: '', email: 'ok@x.com' }])
  })
})

describe('snippet / formatting / flags', () => {
  it('collapses whitespace and truncates with an ellipsis', () => {
    expect(snippetOf('hello\n\n  world')).toBe('hello world')
    expect(snippetOf('abcdef', 5)).toBe('abcd…')
    expect(snippetOf(null)).toBe('')
  })

  it('formats addresses, quoting names with specials', () => {
    expect(formatAddress({ name: 'Jane Doe', email: 'jane@x.com' })).toBe('Jane Doe <jane@x.com>')
    expect(formatAddress({ name: 'Doe, Jane', email: 'jane@x.com' })).toBe(
      '"Doe, Jane" <jane@x.com>',
    )
    expect(formatAddress({ name: '', email: 'jane@x.com' })).toBe('jane@x.com')
  })

  it('reads \\Seen flags case-insensitively', () => {
    expect(isSeenFlags(['\\Seen', '\\Answered'])).toBe(true)
    expect(isSeenFlags(['\\Recent'])).toBe(false)
    expect(isSeenFlags(null)).toBe(false)
  })

  it('pins the Zoho transport defaults', () => {
    expect(ZOHO_MAIL).toMatchObject({
      imapHost: 'imap.zoho.com',
      imapPort: 993,
      smtpHost: 'smtp.zoho.com',
      smtpPort: 587,
    })
  })
})
