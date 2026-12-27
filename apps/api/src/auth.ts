import { ERROR_CODES, type ErrorCode } from '@mailx/contract'
import { hashToken } from '@mailx/core'
import {
  findApiTokenWithUserByTokenHash,
  findSessionWithUserByTokenHash,
  touchApiToken,
  touchSession,
  type ApiToken,
  type Db,
  type Session,
  type User,
} from '@mailx/db'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { cookieShouldBeSecure, isOriginAllowed, type ApiConfig } from './config.ts'

export const SESSION_COOKIE = 'mx_session'

export type AuthTransport = 'cookie' | 'bearer'
export type AuthContext = {
  user: User
  session: Session
  transport: AuthTransport
  /** Present when the caller authenticated with a personal API token (M6). */
  apiToken?: ApiToken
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
  if (!found) {
    // Personal API tokens (mxp_…) authenticate as a synthetic device session.
    const api = findApiTokenWithUserByTokenHash(db, hashToken(token))
    if (!api) {
      return { ok: false, status: 401, code: ERROR_CODES.authRequired, message: 'Authentication required.' }
    }
    if (
      api.token.revokedAt !== null ||
      (api.token.expiresAt !== null && api.token.expiresAt <= nowMs)
    ) {
      return { ok: false, status: 401, code: ERROR_CODES.authRequired, message: 'Authentication required.' }
    }
    if (api.user.status !== 'active') {
      return { ok: false, status: 403, code: ERROR_CODES.accountDisabled, message: 'This account is disabled.' }
    }
    touchApiToken(db, api.token.id, nowMs)
    const synthetic: Session = {
      id: api.token.id,
      userId: api.user.id,
      kind: 'device',
      deviceName: `API token: ${api.token.name}`,
      createdAt: api.token.createdAt,
      lastUsedAt: nowMs,
      expiresAt: api.token.expiresAt ?? nowMs + config.sessionTtlMs,
      revokedAt: null,
    }
    return {
      ok: true,
      auth: { user: api.user, session: synthetic, transport, apiToken: api.token },
    }
  }
  if (found.session.revokedAt !== null || found.session.expiresAt <= nowMs) {
    return { ok: false, status: 401, code: ERROR_CODES.authRequired, message: 'Authentication required.' }
  }
  if (found.user.status !== 'active') {
    return { ok: false, status: 403, code: ERROR_CODES.accountDisabled, message: 'This account is disabled.' }
  }
  // Sliding expiry: every authenticated request extends the session.
  const expiresAt = nowMs + config.sessionTtlMs
  touchSession(db, found.session.id, nowMs, expiresAt)
  return {
    ok: true,
    auth: {
      user: found.user,
      session: { ...found.session, lastUsedAt: nowMs, expiresAt },
      transport,
    },
  }
}

type AuthResult =
  | { ok: true; auth: AuthContext }
  | { ok: false; status: number; code: ErrorCode; message: string }

const READ_ONLY_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/** Deny mutations performed with a read-only personal API token (M8). */
function finish(result: AuthResult, req: FastifyRequest): AuthResult {
  if (
    result.ok &&
    result.auth.apiToken?.scope === 'read_only' &&
    !READ_ONLY_METHODS.has(req.method.toUpperCase())
  ) {
    return {
      ok: false,
      status: 403,
      code: ERROR_CODES.forbidden,
      message: 'This API token is read-only.',
    }
  }
  return result
}

/**
 * Resolve the caller from `Authorization: Bearer *** or the `mx_session`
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
    return finish(resolveToken(db, config, nowMs, token, 'bearer'), req)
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

  return finish(resolveToken(db, config, nowMs, token, 'cookie'), req)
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
