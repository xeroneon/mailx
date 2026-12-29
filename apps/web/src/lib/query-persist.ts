import type { Query, QueryClient } from '@tanstack/react-query'

/**
 * Persist the read-only mail query cache to localStorage so reopening MailX
 * paints mail immediately and revalidates in the background instead of showing
 * loading bars. Auth-sensitive queries (sessions, tokens, passkeys) are never
 * persisted; logout clears the snapshot.
 */
const STORAGE_KEY = 'mailx.query-cache.v1'
const CACHE_VERSION = 1
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000

const PERSIST_ROOTS = new Set([
  'me',
  'settings',
  'accounts',
  'folders',
  'messages',
  'message',
  'thread',
])

const MAX_ENTRIES_BY_ROOT: Record<string, number> = {
  me: 1,
  settings: 1,
  accounts: 2,
  folders: 8,
  messages: 24,
  message: 150,
  thread: 120,
}

type PersistedEntry = { k: string; d: unknown; u: number }
type PersistedSnapshot = { v: number; entries: PersistedEntry[] }

function rootOf(query: Query): string | null {
  const key = query.queryKey
  if (!Array.isArray(key) || key.length === 0) return null
  const root = String(key[0])
  return PERSIST_ROOTS.has(root) ? root : null
}

function isPersistable(query: Query): boolean {
  if (rootOf(query) === null) return false
  if (query.state.status !== 'success') return false
  if (query.state.data === undefined) return false
  return true
}

export function hydrateQueryCache(client: QueryClient): void {
  if (typeof window === 'undefined') return
  let raw: string | null = null
  try {
    raw = window.localStorage.getItem(STORAGE_KEY)
  } catch {
    return
  }
  if (!raw) return
  let snapshot: PersistedSnapshot
  try {
    snapshot = JSON.parse(raw) as PersistedSnapshot
  } catch {
    return
  }
  if (!snapshot || snapshot.v !== CACHE_VERSION || !Array.isArray(snapshot.entries)) return
  const now = Date.now()
  for (const entry of snapshot.entries) {
    if (!entry || typeof entry.k !== 'string' || typeof entry.u !== 'number') continue
    if (now - entry.u > MAX_AGE_MS) continue
    let key: unknown
    try {
      key = JSON.parse(entry.k)
    } catch {
      continue
    }
    if (!Array.isArray(key) || key.length === 0) continue
    const root = String(key[0])
    if (!PERSIST_ROOTS.has(root)) continue
    try {
      client.setQueryData(key, entry.d, { updatedAt: entry.u })
    } catch {
      // Ignore malformed entries; the network fetch will populate fresh data.
    }
  }
}

export function clearPersistedQueryCache(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Storage unavailable (private mode); nothing to clear.
  }
}

function buildSnapshot(client: QueryClient): PersistedSnapshot {
  const now = Date.now()
  const byRoot = new Map<string, Query[]>()
  for (const query of client.getQueryCache().getAll()) {
    if (!isPersistable(query)) continue
    const root = rootOf(query)
    if (!root) continue
    if (now - query.state.dataUpdatedAt > MAX_AGE_MS) continue
    const list = byRoot.get(root) ?? []
    list.push(query)
    byRoot.set(root, list)
  }
  const entries: PersistedEntry[] = []
  for (const [root, list] of byRoot) {
    const cap = MAX_ENTRIES_BY_ROOT[root] ?? 20
    list.sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)
    for (const query of list.slice(0, cap)) {
      entries.push({
        k: JSON.stringify(query.queryKey),
        d: query.state.data,
        u: query.state.dataUpdatedAt,
      })
    }
  }
  return { v: CACHE_VERSION, entries }
}

function save(client: QueryClient): void {
  if (typeof window === 'undefined') return
  let snapshot = buildSnapshot(client)
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot))
      return
    } catch {
      // Quota exceeded: drop the oldest detail entries and try again.
      const cutoff = snapshot.entries.length > 0
        ? snapshot.entries[Math.floor(snapshot.entries.length / 2)]?.u ?? 0
        : 0
      snapshot = {
        v: CACHE_VERSION,
        entries: snapshot.entries.filter((entry) => entry.u >= cutoff).slice(0, Math.max(10, Math.floor(snapshot.entries.length / 2))),
      }
      if (snapshot.entries.length === 0) break
    }
  }
}

export function startQueryCachePersistence(client: QueryClient): () => void {
  if (typeof window === 'undefined') return () => undefined
  let timer: number | null = null
  const flush = () => {
    if (timer !== null) {
      window.clearTimeout(timer)
      timer = null
    }
    save(client)
  }
  const schedule = () => {
    if (timer !== null) return
    timer = window.setTimeout(flush, 400)
  }
  const unsubscribe = client.getQueryCache().subscribe(schedule)
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') flush()
  }
  window.addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', onVisibility)
  return () => {
    flush()
    unsubscribe()
    window.removeEventListener('pagehide', flush)
    document.removeEventListener('visibilitychange', onVisibility)
    if (timer !== null) window.clearTimeout(timer)
  }
}
