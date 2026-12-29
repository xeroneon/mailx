import { resolve } from 'node:path'

export const MAILX_VERSION = '2.5.0'
export const DEFAULT_SESSION_TTL_DAYS = 30

export type ApiConfig = {
  port: number
  host: string
  dataDir: string
  publicUrl: string
  allowedOrigins: string[]
  allowSignup: boolean
  sessionTtlMs: number
  logLevel: string
  version: string
  /** How often the sync engine polls IMAP for new mail (M1). */
  syncIntervalMs: number
  /** Max wait on a UnifiedPush endpoint POST before dropping it (M4). */
  pushTimeoutMs: number
  /** IANA timezone used to evaluate notification quiet hours. */
  timeZone: string
  /** Newest envelopes fetched per folder on the first sync (incremental after). */
  initialSyncLimit: number
  /** How many recent uncached message bodies to warm in the background (0 = off). */
  bodyPrefetchLimit: number
  /** M8: login/signup brute-force throttling + account lockout. */
  authMaxAttempts: number
  authIpMaxAttempts: number
  authWindowMs: number
  authLockoutMs: number
  /** M9: attachment binary cache budget + max age. */
  attachmentCacheMaxBytes: number
  attachmentCacheTtlMs: number
  /** M9: snooze restore retry cap + base backoff. */
  snoozeMaxAttempts: number
  snoozeBackoffMs: number
  /** Optional ContactsX integration (M11): contacts autocomplete + Add to ContactsX. */
  contactsxUrl: string
  contactsxToken: string
  contactsxTimeoutMs: number
}

function intFromEnv(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function nonNegativeIntFromEnv(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') return fallback
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const publicUrl = (env.MAILX_PUBLIC_URL?.trim() || 'http://localhost:3300').replace(/\/+$/, '')
  const extraOrigins = (env.MAILX_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
  let publicOrigin: string | null = null
  try {
    publicOrigin = new URL(publicUrl).origin
  } catch {
    publicOrigin = null
  }
  const ttlDays = Number(env.MAILX_SESSION_TTL_DAYS)
  return {
    port: intFromEnv(env.MAILX_PORT, 3301),
    host: env.MAILX_HOST?.trim() || '127.0.0.1',
    dataDir: resolve(env.MAILX_DATA_DIR?.trim() || '.data'),
    publicUrl,
    allowedOrigins: extraOrigins.length > 0 ? extraOrigins : publicOrigin ? [publicOrigin] : [],
    allowSignup: (env.MAILX_ALLOW_SIGNUP ?? 'true').trim().toLowerCase() !== 'false',
    sessionTtlMs:
      (Number.isFinite(ttlDays) && ttlDays > 0 ? ttlDays : DEFAULT_SESSION_TTL_DAYS) *
      24 *
      60 *
      60 *
      1000,
    logLevel: env.MAILX_LOG_LEVEL?.trim() || 'info',
    version: env.MAILX_VERSION?.trim() || MAILX_VERSION,
    syncIntervalMs: intFromEnv(env.MAILX_SYNC_INTERVAL_MS, 120_000),
    pushTimeoutMs: intFromEnv(env.MAILX_PUSH_TIMEOUT_MS, 4000),
    timeZone: env.MAILX_TIMEZONE?.trim() || 'America/Los_Angeles',
    initialSyncLimit: intFromEnv(env.MAILX_INITIAL_SYNC_LIMIT, 120),
    bodyPrefetchLimit: nonNegativeIntFromEnv(env.MAILX_BODY_PREFETCH_LIMIT, 30),
    authMaxAttempts: intFromEnv(env.MAILX_AUTH_MAX_ATTEMPTS, 10),
    authIpMaxAttempts: intFromEnv(env.MAILX_AUTH_IP_MAX_ATTEMPTS, 30),
    authWindowMs: intFromEnv(env.MAILX_AUTH_WINDOW_MS, 15 * 60_000),
    authLockoutMs: intFromEnv(env.MAILX_AUTH_LOCKOUT_MS, 15 * 60_000),
    attachmentCacheMaxBytes:
      intFromEnv(env.MAILX_ATTACHMENT_CACHE_MAX_MB, 500) * 1024 * 1024,
    attachmentCacheTtlMs:
      intFromEnv(env.MAILX_ATTACHMENT_CACHE_TTL_DAYS, 30) * 24 * 60 * 60 * 1000,
    snoozeMaxAttempts: intFromEnv(env.MAILX_SNOOZE_MAX_ATTEMPTS, 5),
    snoozeBackoffMs: intFromEnv(env.MAILX_SNOOZE_BACKOFF_MS, 60_000),
    contactsxUrl: (env.MAILX_CONTACTSX_URL?.trim() || '').replace(/\/+$/, ''),
    contactsxToken: env.MAILX_CONTACTSX_TOKEN?.trim() || '',
    contactsxTimeoutMs: intFromEnv(env.MAILX_CONTACTSX_TIMEOUT_MS, 3500),
  }
}

/**
 * True when a browser Origin is allowed to make a cookie-authenticated
 * mutating request: explicitly allowed in config, or same-host as the request.
 */
export function isOriginAllowed(
  origin: string | undefined,
  hostHeader: string | undefined,
  allowedOrigins: string[],
): boolean {
  if (!origin) return false
  let parsed: URL
  try {
    parsed = new URL(origin)
  } catch {
    return false
  }
  if (parsed.origin === 'null') return false
  if (allowedOrigins.includes(parsed.origin)) return true
  if (hostHeader) {
    const host = hostHeader.trim().toLowerCase()
    if (parsed.host.toLowerCase() === host) return true
  }
  return false
}

/**
 * Whether the session cookie should carry `Secure`. Honors X-Forwarded-Proto
 * (tunnel/Caddy); falls back to the public URL and loopback/LAN addresses.
 */
export function cookieShouldBeSecure(
  headers: Record<string, string | string[] | undefined>,
  publicUrl: string,
): boolean {
  const raw = headers['x-forwarded-proto']
  const first = (Array.isArray(raw) ? raw[0] : raw)?.split(',')[0]?.trim().toLowerCase()
  if (first === 'https') return true
  if (first === 'http') return false
  const hostHeader = Array.isArray(headers.host) ? headers.host[0] : headers.host
  const host = (hostHeader ?? '').split(':')[0]?.toLowerCase() ?? ''
  if (host === 'localhost' || host === '127.0.0.1' || /^[0-9.]+$/.test(host)) return false
  if (host.endsWith('.local') || host.endsWith('.lan')) return false
  return publicUrl.startsWith('https://')
}
