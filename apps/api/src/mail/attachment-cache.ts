import { existsSync, readdirSync, statSync, unlinkSync } from 'node:fs'
import {
  clearAttachmentCache,
  indexAttachmentText,
  listCachedAttachments,
  type Db,
} from '@mailx/db'
import { htmlToText, sanitizeMailHtml } from './html.ts'

const TEXT_EXTENSIONS = new Set([
  '.txt',
  '.text',
  '.md',
  '.markdown',
  '.csv',
  '.tsv',
  '.json',
  '.log',
  '.yaml',
  '.yml',
  '.xml',
  '.ics',
  '.vcf',
  '.html',
  '.htm',
])

const TEXT_MIME_TYPES = new Set([
  'application/json',
  'application/xml',
  'application/javascript',
  'application/x-yaml',
  'application/yaml',
  'application/calendar+json',
  'text/calendar',
  'text/vcard',
])

const MAX_TEXT_CHARS = 100_000
const MAX_TEXT_INPUT_BYTES = 2 * 1024 * 1024

function extensionOf(filename: string): string {
  const dot = filename.lastIndexOf('.')
  return dot >= 0 ? filename.slice(dot).toLowerCase() : ''
}

function isTextAttachment(filename: string, contentType: string): boolean {
  const base = contentType.split(';')[0]?.trim().toLowerCase() ?? ''
  if (base.startsWith('text/')) return true
  if (TEXT_MIME_TYPES.has(base)) return true
  return TEXT_EXTENSIONS.has(extensionOf(filename))
}

/**
 * Extract searchable text from cached attachment bytes (M9). Supports text-ish
 * types and HTML; PDFs/binary office files return null (not indexed yet).
 */
export function extractAttachmentText(
  filename: string,
  contentType: string,
  content: Buffer,
): string | null {
  if (!content || content.length === 0 || content.length > MAX_TEXT_INPUT_BYTES) return null
  if (!isTextAttachment(filename, contentType)) return null
  const base = contentType.split(';')[0]?.trim().toLowerCase() ?? ''
  const ext = extensionOf(filename)
  let text: string
  if (base === 'text/html' || ext === '.html' || ext === '.htm') {
    text = htmlToText(sanitizeMailHtml(content.toString('utf8')))
  } else {
    text = content.toString('utf8')
  }
  // Strip NUL/control characters except tab/newline, trim, and cap row size.
  text = text
    .replace(/[^\S\r\n]+/g, ' ')
    .split('')
    .filter((char) => {
      const code = char.charCodeAt(0)
      return code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 127)
    })
    .join('')
    .trim()
  if (!text) return null
  return text.slice(0, MAX_TEXT_CHARS)
}

export type IndexableAttachment = {
  id: string
  filename: string
  contentType: string
  content: Buffer
}

/** Index every text-like attachment in a freshly fetched body. */
export function indexAttachmentsForMessage(
  db: Db,
  input: { messageId: string; userId: string; attachments: IndexableAttachment[]; nowMs: number },
): number {
  let indexed = 0
  for (const attachment of input.attachments) {
    // Index every attachment's filename; text is added for text-like types.
    const text = extractAttachmentText(attachment.filename, attachment.contentType, attachment.content) ?? ''
    indexAttachmentText(db, {
      attachmentId: attachment.id,
      messageId: input.messageId,
      userId: input.userId,
      filename: attachment.filename,
      text,
      nowMs: input.nowMs,
    })
    if (text) indexed += 1
  }
  return indexed
}

export type AttachmentCacheOptions = {
  db: Db
  maxBytes: number
  maxAgeMs: number
  nowMs?: number
  /** Optional attachments directory; files unreferenced for orphanMinAgeMs are swept. */
  attachmentsDir?: string
  orphanMinAgeMs?: number
  log?: (fields: Record<string, unknown>, message: string) => void
}

export type AttachmentCachePruneResult = {
  removed: number
  freedBytes: number
  remainingBytes: number
}

/**
 * Bound the attachment binary cache (M9): delete expired cached files, then
 * least-recently-cached files until under maxBytes. Metadata and extracted
 * attachment text remain indexed so search still hits after prune.
 */
export function pruneAttachmentCache(opts: AttachmentCacheOptions): AttachmentCachePruneResult {
  const nowMs = opts.nowMs ?? Date.now()
  const maxBytes = Math.max(0, opts.maxBytes)
  const maxAgeMs = Math.max(0, opts.maxAgeMs)
  const rows = listCachedAttachments(opts.db)
  let total = 0
  let removed = 0
  let freedBytes = 0
  const remaining: Array<{ id: string; path: string; size: number; cachedAt: number | null }> = []

  const drop = (row: { id: string; storedPath: string | null }, size: number) => {
    if (row.storedPath) {
      try {
        if (existsSync(row.storedPath)) unlinkSync(row.storedPath)
      } catch {
        // Best effort; metadata still cleared so it can be re-fetched later.
      }
    }
    clearAttachmentCache(opts.db, row.id)
    removed += 1
    freedBytes += size
    total -= size
  }

  for (const row of rows) {
    if (!row.storedPath) {
      clearAttachmentCache(opts.db, row.id)
      continue
    }
    let size = 0
    try {
      size = statSync(row.storedPath).size
    } catch {
      clearAttachmentCache(opts.db, row.id)
      continue
    }
    total += size
    const age = row.cachedAt === null ? Number.POSITIVE_INFINITY : nowMs - row.cachedAt
    if (age > maxAgeMs) {
      drop(row, size)
      continue
    }
    remaining.push({ id: row.id, path: row.storedPath, size, cachedAt: row.cachedAt })
  }

  for (const row of remaining) {
    if (total <= maxBytes) break
    drop({ id: row.id, storedPath: row.path }, row.size)
  }

  // Remove orphaned files (message deleted/permanently purged) that no DB row
  // references anymore. Only files older than orphanMinAgeMs are touched so a
  // concurrent detail write can never be swept before its row is committed.
  if (opts.attachmentsDir && existsSync(opts.attachmentsDir)) {
    const minAge = opts.orphanMinAgeMs ?? 60 * 60_000
    const referenced = new Set(
      listCachedAttachments(opts.db)
        .map((row) => row.storedPath)
        .filter((value): value is string => Boolean(value)),
    )
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = `${dir}/${entry.name}`
        if (entry.isDirectory()) {
          walk(full)
        } else if (entry.isFile() && !referenced.has(full)) {
          try {
            const stat = statSync(full)
            if (nowMs - stat.mtimeMs > minAge) {
              unlinkSync(full)
              removed += 1
              freedBytes += stat.size
            }
          } catch {
            // Best effort.
          }
        }
      }
    }
    try {
      walk(opts.attachmentsDir)
    } catch {
      // Best effort.
    }
  }

  opts.log?.({ removed, freedBytes, remainingBytes: total }, 'attachment cache pruned')
  return { removed, freedBytes, remainingBytes: total }
}
