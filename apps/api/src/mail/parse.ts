import { simpleParser, type ParsedMail } from 'mailparser'
import type { MailAddress } from '@mailx/core'
import { htmlToText, sanitizeMailHtml } from './html.ts'
import type { RemoteAttachment, RemoteBody } from './types.ts'

/** mailparser address objects → contract `{name,email}[]`. */
export function toAddresses(field: unknown): MailAddress[] {
  const objects = Array.isArray(field) ? field : field ? [field] : []
  const out: MailAddress[] = []
  for (const object of objects) {
    const value = (object as { value?: unknown })?.value
    const items = Array.isArray(value) ? value : []
    for (const item of items) {
      const address = (item as { address?: unknown })?.address
      const name = (item as { name?: unknown })?.name
      if (typeof address !== 'string' || !address.trim()) continue
      out.push({
        name: typeof name === 'string' ? name.slice(0, 200) : '',
        email: address.trim().toLowerCase().slice(0, 320),
      })
    }
  }
  return out
}

/**
 * Normalize a simpleParser result into the server's cached body shape:
 * sanitized HTML, plain text, downloadable attachments (inline cid images are
 * skipped in M1 — no remote images are offered).
 */
export function normalizeParsedMail(parsed: ParsedMail): RemoteBody {
  const htmlRaw = typeof parsed.html === 'string' ? parsed.html : null
  const html = htmlRaw && htmlRaw.trim() ? sanitizeMailHtml(htmlRaw) : null
  const rawText = typeof parsed.text === 'string' ? parsed.text : ''
  const text = rawText.trim() ? rawText.trim() : html ? htmlToText(html) : null

  const attachments: RemoteAttachment[] = []
  for (const att of parsed.attachments ?? []) {
    const content = att.content
    if (!Buffer.isBuffer(content) || content.length === 0) continue
    if (att.contentDisposition === 'inline' && att.related) continue
    attachments.push({
      filename: att.filename?.trim() || 'attachment',
      contentType: att.contentType?.trim() || 'application/octet-stream',
      sizeBytes: content.length,
      content,
      contentId: att.cid ?? null,
      partId: null,
    })
  }

  return {
    text,
    html,
    attachments,
    snippetSource: text ?? (html ? htmlToText(html) : ''),
  }
}

export async function parseRawMail(raw: Buffer): Promise<RemoteBody> {
  const parsed = await simpleParser(raw)
  return normalizeParsedMail(parsed)
}
