import nodemailer from 'nodemailer'
import { parseAddressList, type MailAddress } from '@mailx/core'
import type { AccountCredentials } from './types.ts'

export type OutgoingAddressList = MailAddress[]

/** Parse a comma-separated address header field into validated addresses. */
export function parseRecipients(input: string | string[] | undefined): OutgoingAddressList {
  if (input === undefined) return []
  const raw = Array.isArray(input) ? input.join(', ') : input
  if (!raw.trim()) return []
  return parseAddressList(raw).filter((address) => address.email.includes('@'))
}

export function messageIdFor(nowMs: number, fromEmail: string): string {
  const domain = fromEmail.split('@')[1]?.replace(/[^a-z0-9.-]/gi, '') || 'mailx.local'
  const token = `${nowMs.toString(36)}.${Math.random().toString(36).slice(2, 12)}`
  return `<mailx.${token}@${domain}>`
}

function formatAddress(address: MailAddress): string {
  const name = address.name.trim()
  if (!name) return address.email
  const escaped = name.replace(/[\\"]/g, '\\$&')
  return `"${escaped}" <${address.email}>`
}

export type RawAttachmentInput = {
  filename: string
  contentType?: string
  content: Buffer
  /** M10: inline cid (without `cid:`) — used by rich HTML `<img src="cid:...">`. */
  contentId?: string | null
}

export type RawMessageInput = {
  fromEmail: string
  fromName?: string
  to: MailAddress[]
  cc: MailAddress[]
  bcc: MailAddress[]
  subject: string
  text: string
  /** M10: sanitized HTML body; text remains the plain fallback. */
  html?: string
  attachments?: RawAttachmentInput[]
  inReplyTo?: string | null
  references?: string[]
  messageId: string
  dateMs: number
}

/** Build the RFC 5322 raw message once; used for both SMTP sending and the Sent copy. */
export async function buildRawMessage(input: RawMessageInput): Promise<Buffer> {
  const from = input.fromName
    ? formatAddress({ name: input.fromName, email: input.fromEmail })
    : input.fromEmail
  const references = [...new Set((input.references ?? []).filter(Boolean))]
  const MailComposer = (await import('nodemailer/lib/mail-composer')).default
  const mail = new MailComposer({
    from,
    to: input.to.map(formatAddress),
    cc: input.cc.map(formatAddress),
    bcc: input.bcc.map(formatAddress),
    subject: input.subject,
    text: input.text,
    html: input.html && input.html.trim() ? input.html : undefined,
    attachments: input.attachments?.length
      ? input.attachments.map((attachment) => ({
          filename: attachment.filename,
          contentType: attachment.contentType || 'application/octet-stream',
          content: attachment.content,
          ...(attachment.contentId
            ? { cid: attachment.contentId, contentDisposition: 'inline' as const }
            : {}),
        }))
      : undefined,
    messageId: input.messageId,
    inReplyTo: input.inReplyTo || undefined,
    references: references.length > 0 ? references : undefined,
    date: new Date(input.dateMs),
  })
  return mail.compile().build()
}

/**
 * Send a raw message through the account's Zoho SMTP (port 587 STARTTLS or
 * 465 implicit TLS), authenticating with the server-stored app password.
 */
export async function sendRawViaSmtp(
  account: AccountCredentials,
  raw: Buffer,
  envelope: { from: string; to: string[] },
): Promise<void> {
  const transporter = nodemailer.createTransport({
    host: account.smtpHost,
    port: account.smtpPort,
    secure: account.smtpSecure === true ? true : account.smtpPort === 465,
    requireTLS: account.smtpPort === 587 ? true : undefined,
    auth: { user: account.username, pass: account.password },
    connectionTimeout: 20_000,
    greetingTimeout: 15_000,
    socketTimeout: 60_000,
    tls: { rejectUnauthorized: true },
  })
  try {
    await transporter.sendMail({
      envelope: { from: envelope.from, to: envelope.to },
      raw,
    })
  } finally {
    transporter.close()
  }
}

export type RawMailer = (
  account: AccountCredentials,
  raw: Buffer,
  envelope: { from: string; to: string[] },
) => Promise<void>
