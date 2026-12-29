import type { MailAddress } from '@mailx/core'
import type { MailAccount } from '@mailx/db'

/** IMAP credentials the gateway needs (never leaves the server). */
export type AccountCredentials = {
  email: string
  imapHost: string
  imapPort: number
  imapSecure: boolean
  smtpHost: string
  smtpPort: number
  smtpSecure: boolean
  username: string
  password: string
}

export function credentialsFromAccount(account: MailAccount): AccountCredentials {
  return {
    email: account.email,
    imapHost: account.imapHost,
    imapPort: account.imapPort,
    imapSecure: account.imapSecure,
    smtpHost: account.smtpHost,
    smtpPort: account.smtpPort,
    smtpSecure: account.smtpSecure,
    username: account.username,
    password: account.password,
  }
}

export type RemoteFolder = {
  path: string
  name: string
  delimiter: string
  specialUse: string | null
  uidValidity: number | null
  uidNext: number | null
  totalCount: number
  unreadCount: number
}

export type RemoteEnvelope = {
  uid: number
  flags: string[]
  sizeBytes: number
  internalDateMs: number | null
  messageId: string | null
  inReplyTo: string | null
  /** Message-ID chain from the References header, when the server returned it. */
  references?: string[]
  subject: string
  from: MailAddress[]
  to: MailAddress[]
  cc: MailAddress[]
  dateMs: number | null
}

export type RemoteAttachment = {
  filename: string
  contentType: string
  sizeBytes: number
  content: Buffer
  contentId: string | null
  partId: string | null
}

export type RemoteBody = {
  text: string | null
  html: string | null
  attachments: RemoteAttachment[]
  /** Plain text (or stripped HTML) used for list snippets. */
  snippetSource: string
}

/**
 * Narrow seam over the IMAP server so sync/routes can be unit-tested with a
 * fake gateway. The production implementation is `ImapflowGateway`.
 */
export interface MailGateway {
  verifyLogin(account: AccountCredentials): Promise<void>
  listFolders(account: AccountCredentials): Promise<RemoteFolder[]>
  fetchEnvelopes(
    account: AccountCredentials,
    path: string,
    fromUid: number,
    toUid: number,
  ): Promise<RemoteEnvelope[]>
  /** Fetch the full message with BODY.PEEK[] (never sets \\Seen). */
  fetchBody(account: AccountCredentials, path: string, uid: number): Promise<RemoteBody | null>
  /**
   * Fetch several bodies over one IMAP connection (background prefetch).
   * Optional so fakes/tests can keep implementing only `fetchBody`.
   */
  fetchBodies?(
    account: AccountCredentials,
    path: string,
    uids: number[],
  ): Promise<Array<{ uid: number; body: RemoteBody | null }>>
  setSeen(account: AccountCredentials, path: string, uid: number, seen: boolean): Promise<void>
  /** Append a raw RFC 5322 message to a mailbox (e.g. Sent copy, drafts). */
  appendMessage(
    account: AccountCredentials,
    path: string,
    raw: Buffer,
    flags?: string[],
  ): Promise<{ uid: number | null }>
  /** Permanently remove messages by UID from a mailbox (draft replace/delete). */
  deleteMessages(account: AccountCredentials, path: string, uids: number[]): Promise<void>
  /** Add/remove the IMAP \\Flagged flag (star). */
  setFlagged(account: AccountCredentials, path: string, uid: number, flagged: boolean): Promise<void>
  /** Move a message UID to another mailbox path. */
  moveMessage(
    account: AccountCredentials,
    path: string,
    uid: number,
    destinationPath: string,
  ): Promise<void>
  /** M10: create a custom mailbox/folder at the root level. */
  createFolder?(account: AccountCredentials, path: string): Promise<void>
}
