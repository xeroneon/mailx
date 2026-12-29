/**
 * Minimal ContactsX REST client (M11): contacts autocomplete + Add to ContactsX.
 * Configured with MAILX_CONTACTSX_URL + MAILX_CONTACTSX_TOKEN (cxs_ service token).
 */
import type { Contact } from '@mailx/contract'

export type ContactsXQuickAddInput = { email: string; name?: string }
export type ContactsXQuickAddResult = { name: string; email: string; created: boolean }

export type ContactsXClient = {
  searchContacts(query: string, limit: number): Promise<Contact[]>
  quickAdd(input: ContactsXQuickAddInput): Promise<ContactsXQuickAddResult>
  recordUse(email: string): Promise<{ updated: number }>
}

type Envelope<T> =
  | { ok: true; data: T }
  | { ok: false; error?: { code?: string; message?: string } }

export function createContactsXClient(opts: {
  url: string
  token: string
  timeoutMs: number
  fetchImpl?: typeof fetch
}): ContactsXClient | null {
  const base = opts.url.trim().replace(/\/+$/, '')
  const token = opts.token.trim()
  if (!base || !token) return null
  const doFetch = opts.fetchImpl ?? fetch

  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), Math.max(500, opts.timeoutMs))
    try {
      const response = await doFetch(`${base}${path}`, {
        ...init,
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
          ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
          ...(init?.headers ?? {}),
        },
        signal: controller.signal,
      })
      let envelope: Envelope<T> | null = null
      try {
        envelope = (await response.json()) as Envelope<T>
      } catch {
        envelope = null
      }
      if (!response.ok || !envelope || !envelope.ok) {
        const message = envelope && !envelope.ok ? envelope.error?.message : undefined
        throw new Error(message || `ContactsX request failed (${response.status})`)
      }
      return envelope.data
    } finally {
      clearTimeout(timer)
    }
  }

  return {
    async searchContacts(query, limit) {
      const q = query.trim()
      if (!q) return []
      const data = await request<{
        contacts?: Array<{ displayName?: string; primaryEmail?: string; useCount?: number }>
      }>(`/api/v1/contacts?q=${encodeURIComponent(q)}&sort=name`)
      const out: Contact[] = []
      const seen = new Set<string>()
      for (const item of data.contacts ?? []) {
        const email = (item.primaryEmail ?? '').trim()
        if (!email || !email.includes('@')) continue
        const key = email.toLowerCase()
        if (seen.has(key)) continue
        seen.add(key)
        out.push({
          name: (item.displayName ?? '').trim(),
          email,
          count: Math.max(0, Math.floor(Number(item.useCount ?? 0) || 0)),
        })
        if (out.length >= limit) break
      }
      return out
    },

    async quickAdd(input) {
      const data = await request<{
        contact?: {
          displayName?: string
          emails?: Array<{ value?: string; primary?: boolean }>
        }
        created?: boolean
      }>('/api/v1/contacts/quick', {
        method: 'POST',
        body: JSON.stringify({ email: input.email, ...(input.name ? { name: input.name } : {}) }),
      })
      const contact = data.contact ?? {}
      const emails = contact.emails ?? []
      const primary = emails.find((e) => e.primary) ?? emails[0]
      const email = (primary?.value ?? input.email).trim()
      return {
        name: (contact.displayName ?? input.name ?? '').trim() || email,
        email,
        created: Boolean(data.created),
      }
    },

    async recordUse(email) {
      const data = await request<{ updated?: number }>('/api/v1/contacts/touch', {
        method: 'POST',
        body: JSON.stringify({ email }),
      })
      return { updated: Math.max(0, Math.floor(Number(data.updated ?? 0) || 0)) }
    },
  }
}
