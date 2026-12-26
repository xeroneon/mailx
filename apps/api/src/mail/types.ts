import type { MailAddress } from '@mailx/core'
import type { MailAccount } from '@mailx/db'

/** IMAP credentials the gateway needs (never leaves the server). */
export type AccountCredentials = {
  email: string
  imapHost: string
  imapPort: number
  imapSecure: boolean
  username: string
  password: string
}

export function credentialsFromAccount(account: MailAccount): AccountCredentials {
  return {
    email: account.email,
    imapHost: account.imapHost,
    imapPort: account.imapPort,
    imapSecure: account.imapSecure,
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
  setSeen(account: AccountCredentials, path: string, uid: number, seen: boolean): Promise<void>
}
