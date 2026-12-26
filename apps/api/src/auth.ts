import { ERROR_CODES, type ErrorCode } from '@mailx/contract'
import { hashToken } from '@mailx/core'
import { findSessionWithUserByTokenHash, touchSession, type Db, type Session, type User } from '@mailx/db'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { cookieShouldBeSecure, isOriginAllowed, type ApiConfig } from './config.ts'

export const SESSION_COOKIE = 'mx_session'

export type AuthTransport = 'cookie' | 'bearer'
export type AuthContext = {
  user: User
  session: Session
  transport: AuthTransport
}

export type AuthDeps = { db: Db; config: ApiConfig; now: () => number }

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  if (!header) return out
  for (const part of header.split(';')) {
    const eq = part.indexOf('=')
    if (eq < 0) continue
    const name = part.slice(0, eq).trim()
    const value = part.slice(eq + 1).trim()
    if (!name) continue
    try {
      out[name] = decodeURIComponent(value)
    } catch {
      out[name] = value
    }
  }
  return out
}

export function serializeSessionCookie(
  token: string,
  opts: { maxAgeSeconds: number; secure: boolean },
): string {
  const parts = [
    `${SESSION_COOKIE}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(opts.maxAgeSeconds))}`,
  ]
  if (opts.secure) parts.push('Secure')
  return parts.join('; ')
}

export function serializeClearedSessionCookie(secure: boolean): string {
  const parts = [`${SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0']
  if (secure) parts.push('Secure')
  return parts.join('; ')
}

export function clearCookieFor(req: FastifyRequest, config: ApiConfig): string {
  return serializeClearedSessionCookie(cookieShouldBeSecure(req.headers, config.publicUrl))
}

export function fail(
  reply: FastifyReply,
  status: number,
  code: ErrorCode,
  message: string,
  details?: Record<string, unknown>,
) {
  return reply.code(status).send({
    ok: false as const,
    error: { code, message, ...(details ? { details } : {}) },
  })
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

function resolveToken(
  db: Db,
  config: ApiConfig,
  nowMs: number,
  token: string,
  transport: AuthTransport,
): { ok: true; auth: AuthContext } | { ok: false; status: number; code: ErrorCode; message: string } {
  const found = findSessionWithUserByTokenHash(db, hashToken(token))
  if (!found) return { ok: false, status: 401, code: ERROR_CODES.authRequired, message: 'Authentication required.' }
  const { session, user } = found
  if (session.revokedAt !== null || session.expiresAt <= nowMs) {
    return { ok: false, status: 401, code: ERROR_CODES.authRequired, message: 'Authentication required.' }
  }
  if (user.status !== 'active') {
    return { ok: false, status: 403, code: ERROR_CODES.accountDisabled, message: 'This account is disabled.' }
  }
  // Sliding expiry: every authenticated request extends the session.
  const expiresAt = nowMs + config.sessionTtlMs
  touchSession(db, session.id, nowMs, expiresAt)
  return {
    ok: true,
    auth: { user, session: { ...session, lastUsedAt: nowMs, expiresAt }, transport },
  }
}

/**
 * Resolve the caller from `Authorization: Bearer <mxs_…>` or the `mx_session`
 * cookie. Bearer takes precedence. Cookie-authenticated mutations are checked
 * against the request Origin (CSRF).
 */
export function authenticate(
  req: FastifyRequest,
  deps: AuthDeps,
): { ok: true; auth: AuthContext } | { ok: false; status: number; code: ErrorCode; message: string } {
  const { db, config } = deps
  const nowMs = deps.now()

  const authorization = req.headers.authorization
  if (typeof authorization === 'string' && authorization.trim().length > 0) {
    const match = /^Bearer\s+(.+)$/i.exec(authorization.trim())
    const token = match?.[1]?.trim()
    if (!token) return { ok: false, status: 401, code: ERROR_CODES.authRequired, message: 'Authentication required.' }
    return resolveToken(db, config, nowMs, token, 'bearer')
  }

  const cookies = parseCookies(req.headers.cookie)
  const token = cookies[SESSION_COOKIE]
  if (!token) return { ok: false, status: 401, code: ERROR_CODES.authRequired, message: 'Authentication required.' }

  if (MUTATING_METHODS.has(req.method.toUpperCase())) {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined
    const host = typeof req.headers.host === 'string' ? req.headers.host : undefined
    if (!isOriginAllowed(origin, host, config.allowedOrigins)) {
      return { ok: false, status: 403, code: ERROR_CODES.csrfRejected, message: 'Cross-site request rejected.' }
    }
  }

  return resolveToken(db, config, nowMs, token, 'cookie')
}

/** Authenticate or write the error reply and return null. */
export function requireAuth(req: FastifyRequest, reply: FastifyReply, deps: AuthDeps): AuthContext | null {
  const result = authenticate(req, deps)
  if (!result.ok) {
    fail(reply, result.status, result.code, result.message)
    return null
  }
  return result.auth
}
