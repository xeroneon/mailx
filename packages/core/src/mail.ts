/**
 * Pure mail helpers shared by the sync engine, API and web app (docs/PLAN.md
 * §2 "Zoho mailbox specifics"). No I/O — everything here is unit-tested.
 */

export type FolderRole =
  | 'inbox'
  | 'sent'
  | 'drafts'
  | 'trash'
  | 'spam'
  | 'archive'
  | 'snooze'
  | 'notification'
  | 'newsletter'
  | 'templates'
  | 'other'

export type MailAddress = { name: string; email: string }

/** Zoho Mail connection defaults (verified on the live mailbox). */
export const ZOHO_MAIL = {
  provider: 'zoho',
  imapHost: 'imap.zoho.com',
  imapPort: 993,
  imapSecure: true,
  smtpHost: 'smtp.zoho.com',
  smtpPort: 587,
  smtpSecure: false,
  authMechanism: 'LOGIN',
} as const

const SPECIAL_USE_ROLES: Record<string, FolderRole> = {
  '\\inbox': 'inbox',
  '\\sent': 'sent',
  '\\sentmail': 'sent',
  '\\drafts': 'drafts',
  '\\draft': 'drafts',
  '\\trash': 'trash',
  '\\junk': 'spam',
  '\\archive': 'archive',
}

const NAME_ROLES: Record<string, FolderRole> = {
  inbox: 'inbox',
  sent: 'sent',
  'sent items': 'sent',
  'sent messages': 'sent',
  drafts: 'drafts',
  draft: 'drafts',
  trash: 'trash',
  'deleted items': 'trash',
  'deleted messages': 'trash',
  spam: 'spam',
  junk: 'spam',
  'junk e-mail': 'spam',
  archive: 'archive',
  archived: 'archive',
  snoozed: 'snooze',
  snooze: 'snooze',
  notification: 'notification',
  notifications: 'notification',
  newsletter: 'newsletter',
  newsletters: 'newsletter',
  templates: 'templates',
  template: 'templates',
}

/**
 * Map an IMAP mailbox name (+ optional SPECIAL-USE flag) to MailX's canonical
 * folder role. Zoho puts "Sent", "Spam", "Snoozed", "Notification",
 * "Newsletter", "Templates" etc. beside INBOX; nested names resolve on their
 * last path segment.
 */
export function folderRole(name: string, specialUse?: string | null): FolderRole {
  const special = specialUse?.trim().toLowerCase()
  if (special && SPECIAL_USE_ROLES[special]) return SPECIAL_USE_ROLES[special]
  const trimmed = name.trim()
  if (!trimmed) return 'other'
  const withoutPrefix = trimmed.replace(/^inbox[./]/i, '')
  const segments = withoutPrefix.split(/[./]/).filter(Boolean)
  const last = (segments[segments.length - 1] ?? trimmed).trim().toLowerCase()
  return NAME_ROLES[last] ?? 'other'
}

/**
 * Folders that can receive new mail the user should be notified about.
 * Zoho routes incoming mail server-side into Notification/Newsletter (and
 * custom folders); only Sent/Drafts/Trash/Spam/Snoozed/Archive/Templates are
 * non-inbound bookkeeping folders.
 */
const NOTIFIABLE_ROLES: ReadonlySet<FolderRole> = new Set<FolderRole>([
  'inbox',
  'notification',
  'newsletter',
  'other',
])

export function isNotifiableFolderRole(role: FolderRole): boolean {
  return NOTIFIABLE_ROLES.has(role)
}

const ROLE_ORDER: Record<FolderRole, number> = {
  inbox: 0,
  notification: 1,
  newsletter: 2,
  sent: 3,
  drafts: 4,
  snooze: 5,
  archive: 6,
  spam: 7,
  trash: 8,
  templates: 9,
  other: 10,
}

/** Sidebar order: canonical roles first, then other folders alphabetically. */
export function compareFolders(
  a: { role: FolderRole; name: string },
  b: { role: FolderRole; name: string },
): number {
  const byRole = ROLE_ORDER[a.role] - ROLE_ORDER[b.role]
  if (byRole !== 0) return byRole
  return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })
}

/** True when IMAP flags mark the message seen (case-insensitive `\Seen`). */
export function isSeenFlags(flags: readonly string[] | null | undefined): boolean {
  return (flags ?? []).some((flag) => flag.trim().toLowerCase() === '\\seen')
}

const SUBJECT_PREFIX = /^\s*(?:re|fwd?)\s*(?:\[\d+\]|\(\d+\))?\s*:\s*/i

/** Strip leading Re:/Fwd:/Fw: (including Re[2]: / Re(2):) and collapse whitespace. */
export function normalizeSubject(subject: string): string {
  let value = subject.replace(/\s+/g, ' ').trim()
  let previous = ''
  while (value !== previous) {
    previous = value
    value = value.replace(SUBJECT_PREFIX, '').trim()
  }
  return value
}

/** Subject for a reply, never stacking a second Re:. */
export function replySubject(subject: string): string {
  const base = normalizeSubject(subject)
  if (!base) return 'Re:'
  return /^\s*re\s*:/i.test(subject) ? subject.trim() : `Re: ${base}`
}

function normalizeMessageId(raw: string | null | undefined): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  const angle = /<([^<>]+)>/.exec(trimmed)
  const inner = (angle?.[1] ?? trimmed).trim().toLowerCase()
  return inner.length > 0 ? inner : null
}

/**
 * Thread root key for conversation grouping: the first References id (oldest)
 * when present, else In-Reply-To, else the message's own Message-ID. Returns a
 * lowercase id without angle brackets, or null when nothing identifies it.
 */
export function threadRootKey(input: {
  messageId?: string | null
  references?: readonly string[] | string | null
  inReplyTo?: string | null
}): string | null {
  const references = Array.isArray(input.references)
    ? input.references
    : typeof input.references === 'string'
      ? input.references.split(/\s+/)
      : []
  for (const ref of references) {
    const id = normalizeMessageId(ref)
    if (id) return id
  }
  return normalizeMessageId(input.inReplyTo) ?? normalizeMessageId(input.messageId)
}

/** Strip surrounding quotes from a display name. */
function cleanName(raw: string): string {
  const trimmed = raw.trim()
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).replace(/\\(["'])/g, '$1').trim()
  }
  return trimmed
}

/** Split a header on commas that are not inside quotes or angle brackets. */
function splitAddressParts(text: string): string[] {
  const parts: string[] = []
  let current = ''
  let quoted = false
  let angle = 0
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i] ?? ''
    if (ch === '\\' && quoted && i + 1 < text.length) {
      current += ch + (text[i + 1] ?? '')
      i += 1
      continue
    }
    if (ch === '"') quoted = !quoted
    if (!quoted && ch === '<') angle += 1
    if (!quoted && ch === '>' && angle > 0) angle -= 1
    if (!quoted && angle === 0 && ch === ',') {
      parts.push(current)
      current = ''
      continue
    }
    current += ch
  }
  if (current.trim()) parts.push(current)
  return parts
}

/**
 * Parse a RFC 5322 address list header into {name,email}[]: supports
 * `Name <a@b>`, `"Name, with comma" <a@b>`, `<a@b>` and bare `a@b`.
 */
export function parseAddressList(header: string | null | undefined): MailAddress[] {
  if (!header) return []
  const out: MailAddress[] = []
  for (const rawPart of splitAddressParts(header)) {
    const part = rawPart.trim()
    if (!part) continue
    const angle = /<([^<>]*)>/.exec(part)
    let name = ''
    let email = ''
    if (angle) {
      email = (angle[1] ?? '').trim()
      name = cleanName(part.slice(0, angle.index))
    } else {
      const paren = /\(([^()]*)\)\s*$/.exec(part)
      if (paren) {
        name = cleanName(paren[1] ?? '')
        email = part.slice(0, paren.index).trim()
      } else {
        email = part
      }
      if (!email.includes('@') && name.includes('@')) {
        const swap = email
        email = name
        name = swap
      }
    }
    email = email.trim().toLowerCase()
    if (!email.includes('@') || /\s/.test(email)) continue
    out.push({ name: name.slice(0, 200), email: email.slice(0, 320) })
  }
  return out
}

/** Plain-text preview line for list rows: collapse whitespace, truncate. */
export function snippetOf(text: string | null | undefined, max = 180): string {
  if (!text) return ''
  const flat = text.replace(/\s+/g, ' ').trim()
  if (flat.length <= max) return flat
  return `${flat.slice(0, Math.max(0, max - 1)).trimEnd()}…`
}

/** `Xeroneon <xeroneon@xeroneon.dev>` for headers. */
export function formatAddress(address: MailAddress): string {
  if (!address.name) return address.email
  const needsQuote = /[",<>()@;:\\]/.test(address.name)
  const safe = address.name.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  return needsQuote ? `"${safe}" <${address.email}>` : `${address.name} <${address.email}>`
}
