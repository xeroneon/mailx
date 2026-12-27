/**
 * Parse mbox / .eml uploads into raw RFC 5322 messages (M10).
 * Uses byte-preserving latin1 string handling so binary attachment bytes in
 * MIME bodies survive untouched; only mbox `From ` separators and `>From `
 * quoting are interpreted.
 */
export function parseMailArchive(
  content: Buffer,
  filename: string,
  maxMessages = 500,
): { messages: Buffer[]; skipped: number } {
  const lower = filename.toLowerCase()
  if (lower.endsWith('.eml')) {
    return content.length > 0 ? { messages: [content], skipped: 0 } : { messages: [], skipped: 0 }
  }
  const text = content.toString('latin1')
  if (!/(^|\n)From /.test(text)) {
    return content.length > 0 ? { messages: [content], skipped: 0 } : { messages: [], skipped: 0 }
  }
  const lines = text.split('\n')
  const messages: Buffer[] = []
  let current: string[] | null = null
  let skipped = 0
  const flush = () => {
    if (!current) return
    // Remove trailing blank separator line only.
    while (current.length > 0 && current[current.length - 1]!.trim() === '') current.pop()
    if (current.length > 0) {
      if (messages.length >= maxMessages) {
        skipped += 1
      } else {
        messages.push(Buffer.from(current.join('\n') + '\n', 'latin1'))
      }
    }
    current = null
  }
  for (const line of lines) {
    if (line.startsWith('From ')) {
      flush()
      current = []
      continue
    }
    if (current === null) {
      // Preamble before first separator; ignore.
      continue
    }
    // mboxrd quoting: any line starting with >From (or >>From) loses one >.
    current.push(/^>+From /.test(line) ? line.slice(1) : line)
  }
  flush()
  return { messages, skipped }
}
