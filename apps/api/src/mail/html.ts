import sanitizeHtml from 'sanitize-html'

const ALLOWED_TAGS = [
  'a',
  'b',
  'blockquote',
  'br',
  'caption',
  'code',
  'div',
  'em',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'i',
  'img',
  'li',
  'ol',
  'p',
  'pre',
  's',
  'small',
  'span',
  'strong',
  'sub',
  'sup',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'tr',
  'u',
  'ul',
]

/**
 * Sanitize untrusted mail HTML for the web reader (docs/PLAN.md invariants):
 * scripts/styles/iframes/forms and remote images (`img`, CSS url()) are
 * dropped; links survive only as http/https/mailto and open in a new tab.
 */
export function sanitizeMailHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ['href', 'title', 'rel', 'target'],
      img: ['src', 'alt', 'title', 'width', 'height'],
    },
    // M10: `cid:` images are rewritten to authenticated local attachment URLs
    // after sanitization; all remote/data images are still dropped.
    allowedSchemes: ['http', 'https', 'mailto', 'cid'],
    allowedSchemesByTag: { img: ['cid'] },
    disallowedTagsMode: 'discard',
    exclusiveFilter: (frame) =>
      frame.tag === 'img' && !/^cid:/i.test(frame.attribs.src ?? ''),
    transformTags: {
      a: sanitizeHtml.simpleTransform('a', {
        rel: 'noopener noreferrer nofollow',
        target: '_blank',
      }),
    },
  }).trim()
}

/**
 * Rewrite sanitized `<img src="cid:...">` tags to local authenticated
 * attachment URLs; images whose cid has no matching attachment are removed.
 */
export function rewriteInlineCidImages(
  html: string,
  urlsByContentId: Map<string, string>,
): string {
  if (!html.includes('cid:')) return html
  return html.replace(/<img\b[^>]*>/gi, (tag) => {
    const match = /\bsrc\s*=\s*(?:"cid:([^"]*)"|'cid:([^']*)'|cid:([^\s>]+))/i.exec(tag)
    if (!match) return ''
    const raw = match[1] ?? match[2] ?? match[3] ?? ''
    let cid = raw
    try {
      cid = decodeURIComponent(raw)
    } catch {
      // Keep raw.
    }
    const url =
      urlsByContentId.get(cid) ??
      urlsByContentId.get(cid.toLowerCase()) ??
      urlsByContentId.get(raw.toLowerCase())
    if (!url) return ''
    return tag.replace(match[0], `src="${url}"`)
  })
}

const NAMED_ENTITIES: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
}

/** Plain-text rendering of (already sanitized) mail HTML for snippets/fallbacks. */
export function htmlToText(html: string): string {
  const withBreaks = html
    .replace(/<\s*br\s*\/?\s*>/gi, '\n')
    .replace(/<\/\s*(?:p|div|tr|li|h[1-6]|blockquote)\s*>/gi, '\n')
  const stripped = withBreaks.replace(/<[^>]+>/g, ' ')
  const decoded = stripped.replace(/&(?:nbsp|amp|lt|gt|quot|#39|apos);/g, (m) => NAMED_ENTITIES[m] ?? m)
  return decoded
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
}
