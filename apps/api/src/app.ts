import {
  API_PREFIX,
  ERROR_CODES,
  loginRequestSchema,
  signupRequestSchema,
  type AuthData,
} from '@mailx/contract'
import {
  displayNameFromEmail,
  hashPassword,
  hashToken,
  isValidEmail,
  newId,
  newSessionToken,
  normalizeEmail,
  validateDisplayName,
  validatePassword,
  verifyPassword,
} from '@mailx/core'
import {
  consumeRecoveryCode,
  countUsers,
  createSession,
  createUser,
  findUserByEmail,
  getTotp,
  listSessionsForUser,
  revokeSessionForUser,
  touchTotpStep,
  type Db,
  type Session,
  type SessionKind,
  type User,
} from '@mailx/db'
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify'
import { clearCookieFor, fail, parseCookies, requireAuth, serializeSessionCookie, type AuthDeps } from './auth.ts'
import { parseBody } from './body.ts'
import { cookieShouldBeSecure, type ApiConfig } from './config.ts'
import { authData, meData, serializeSession } from './serialize.ts'
import { AuthRateLimiter } from './rate-limit.ts'
import { ImapflowGateway } from './mail/gateway.ts'
import { MessageBodyService } from './mail/body-cache.ts'
import type { SyncEngine } from './mail/sync.ts'
import type { MailGateway } from './mail/types.ts'
import { PushNotifier } from './mail/push.ts'
import { ScheduledSendService } from './mail/scheduled.ts'
import { normalizeRecoveryCode, verifyTotp } from './mfa.ts'
import { registerFilterRoutes } from './routes/filters.ts'
import { registerFolderRoutes } from './routes/folders.ts'
import { createContactsXClient } from './contactsx.ts'
import { registerImportMailRoutes } from './routes/import-mail.ts'
import { registerMailRoutes } from './routes/mail.ts'
import { registerMfaRoutes } from './routes/mfa.ts'
import { registerPushRoutes } from './routes/push.ts'
import { registerScheduledSendRoutes } from './routes/scheduled.ts'
import { registerSettingsRoutes } from './routes/settings.ts'
import { registerSnoozeRoutes } from './routes/snooze.ts'
import { registerTemplateRoutes } from './routes/templates.ts'
import { registerTokenRoutes } from './routes/tokens.ts'
import { registerUploadRoutes } from './routes/uploads.ts'

export type AppOptions = {
  config: ApiConfig
  db: Db
  now?: () => number
  logger?: boolean
  gateway?: MailGateway
  engine?: SyncEngine
  /** Optional fetch override for ContactsX integration tests. */
  contactsxFetch?: typeof fetch
  sendRaw?: import('./mail/send.ts').RawMailer
  notifier?: PushNotifier
  scheduled?: ScheduledSendService
  bodyCache?: import('./mail/body-cache.ts').MessageBodyService
}

const DUMMY_PASSWORD_HASH = hashPassword('mailx-timing-equalizer-not-a-real-password')

function deviceNameFor(kind: SessionKind, raw: string | undefined): string | null {
  if (kind !== 'device') return null
  const trimmed = raw?.trim()
  return trimmed && trimmed.length > 0 ? trimmed.slice(0, 80) : 'Android device'
}

function isUniqueViolation(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code ?? ''
  return code.includes('SQLITE_CONSTRAINT')
}

export function buildApp(opts: AppOptions): FastifyInstance {
  const { config, db } = opts
  const now = opts.now ?? (() => Date.now())
  const app = Fastify({
    logger:
      opts.logger === false
        ? false
        : {
            level: config.logLevel,
            redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
          },
    trustProxy: true,
    bodyLimit: 1024 * 1024,
  })

  const deps: AuthDeps = { db, config, now }

  // M8: brute-force throttle + temporary lockout (email and IP buckets).
  const emailLimiter = new AuthRateLimiter({
    maxAttempts: config.authMaxAttempts,
    windowMs: config.authWindowMs,
    lockoutMs: config.authLockoutMs,
  })
  const ipLimiter = new AuthRateLimiter({
    maxAttempts: config.authIpMaxAttempts,
    windowMs: config.authWindowMs,
    lockoutMs: config.authLockoutMs,
  })
  const ipKey = (req: FastifyRequest) => `ip:${req.ip}`
  const emailKey = (email: string) => `email:${email}`
  const authBlocked = (
    reply: FastifyReply,
    ...checks: Array<{ allowed: true } | { allowed: false; retryAfterSeconds: number }>
  ): boolean => {
    const blocked = checks.find(
      (check): check is { allowed: false; retryAfterSeconds: number } => !check.allowed,
    )
    if (!blocked) return false
    reply.header('retry-after', String(blocked.retryAfterSeconds))
    fail(
      reply,
      429,
      ERROR_CODES.rateLimited,
      'Too many sign-in attempts. Try again later.',
      { retryAfterSeconds: blocked.retryAfterSeconds },
    )
    return true
  }

  // M7: raw binary body for outgoing attachment uploads.
  app.addContentTypeParser(
    'application/octet-stream',
    { parseAs: 'buffer', bodyLimit: 10 * 1024 * 1024 + 1024 },
    (_req, body, done) => done(null, body),
  )

  // Security headers on every response (M6 hardening; CSP is left to the
  // SSR/proxy layer because TanStack injects inline hydration scripts).
  app.addHook('onSend', async (_req, reply, payload) => {
    reply.header('x-content-type-options', 'nosniff')
    reply.header('x-frame-options', 'DENY')
    reply.header('referrer-policy', 'no-referrer')
    reply.header('permissions-policy', 'camera=(), microphone=(), geolocation=()')
    return payload
  })

  const issueSession = (
    userId: string,
    kind: SessionKind,
    deviceName: string | undefined,
    ts: number,
  ): { session: Session; token: string } => {
    const token = newSessionToken()
    const session = createSession(db, {
      id: newId('ses'),
      userId,
      tokenHash: hashToken(token),
      kind,
      deviceName: deviceNameFor(kind, deviceName),
      createdAt: ts,
      expiresAt: ts + config.sessionTtlMs,
    })
    return { session, token }
  }

  const sendAuth = (
    req: FastifyRequest,
    reply: FastifyReply,
    status: number,
    user: User,
    session: Session,
    token: string,
    kind: SessionKind,
  ) => {
    if (kind === 'browser') {
      reply.header(
        'set-cookie',
        serializeSessionCookie(token, {
          maxAgeSeconds: config.sessionTtlMs / 1000,
          secure: cookieShouldBeSecure(req.headers, config.publicUrl),
        }),
      )
    }
    const data: AuthData = authData(user, session, kind === 'device' ? token : undefined)
    return reply.code(status).send({ ok: true, data })
  }

  // ── Health ────────────────────────────────────────────────────────────────
  app.get(`${API_PREFIX}/health`, async () => ({
    ok: true as const,
    data: {
      name: 'mailx' as const,
      version: config.version,
      status: 'ok' as const,
      time: new Date(now()).toISOString(),
    },
  }))

  // ── Auth ──────────────────────────────────────────────────────────────────
  app.post(`${API_PREFIX}/auth/signup`, async (req, reply) => {
    const parsed = parseBody(signupRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const body = parsed.data
    if (!config.allowSignup && countUsers(db) > 0) {
      return fail(reply, 403, ERROR_CODES.signupDisabled, 'Sign-up is disabled on this server.')
    }
    const ipBucket = ipKey(req)
    if (authBlocked(reply, ipLimiter.check(ipBucket, now()))) return
    const email = normalizeEmail(body.email)
    if (!isValidEmail(email)) {
      ipLimiter.fail(ipBucket, now())
      return fail(reply, 400, ERROR_CODES.validation, 'Enter a valid email address.', {
        issues: [{ path: 'email', message: 'Enter a valid email address.' }],
      })
    }
    const password = validatePassword(body.password)
    if (!password.ok) {
      ipLimiter.fail(ipBucket, now())
      return fail(reply, 400, ERROR_CODES.validation, password.reason, {
        issues: [{ path: 'password', message: password.reason }],
      })
    }
    let displayName = displayNameFromEmail(email)
    if (body.displayName !== undefined) {
      const checked = validateDisplayName(body.displayName)
      if (!checked.ok) {
        ipLimiter.fail(ipBucket, now())
        return fail(reply, 400, ERROR_CODES.validation, checked.reason, {
          issues: [{ path: 'displayName', message: checked.reason }],
        })
      }
      displayName = checked.value
    }
    if (findUserByEmail(db, email)) {
      ipLimiter.fail(ipBucket, now())
      return fail(reply, 409, ERROR_CODES.emailTaken, 'An account with that email already exists.')
    }
    const kind: SessionKind = body.client ?? 'browser'
    const ts = now()
    let created: User
    try {
      created = createUser(db, {
        id: newId('usr'),
        email,
        displayName,
        passwordHash: hashPassword(password.value),
        createdAt: ts,
      })
    } catch (err) {
      if (isUniqueViolation(err)) {
        ipLimiter.fail(ipBucket, now())
        return fail(reply, 409, ERROR_CODES.emailTaken, 'An account with that email already exists.')
      }
      throw err
    }
    ipLimiter.reset(ipBucket)
    const { session, token } = issueSession(created.id, kind, body.deviceName, ts)
    return sendAuth(req, reply, 201, created, session, token, kind)
  })

  app.post(`${API_PREFIX}/auth/login`, async (req, reply) => {
    const parsed = parseBody(loginRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid request body.', parsed.details)
    }
    const body = parsed.data
    const email = normalizeEmail(body.email)
    const ipBucket = ipKey(req)
    const emailBucket = emailKey(email)
    if (authBlocked(reply, emailLimiter.check(emailBucket, now()), ipLimiter.check(ipBucket, now()))) {
      return
    }
    const user = findUserByEmail(db, email)
    const valid = user
      ? verifyPassword(body.password, user.passwordHash)
      : verifyPassword(body.password, DUMMY_PASSWORD_HASH) && false
    if (!user || !valid) {
      emailLimiter.fail(emailBucket, now())
      ipLimiter.fail(ipBucket, now())
      return fail(reply, 401, ERROR_CODES.invalidCredentials, 'Email or password is incorrect.')
    }
    if (user.status !== 'active') {
      emailLimiter.fail(emailBucket, now())
      ipLimiter.fail(ipBucket, now())
      return fail(reply, 403, ERROR_CODES.accountDisabled, 'This account is disabled.')
    }
    // M10: TOTP / recovery-code second factor when enabled.
    const totp = getTotp(db, user.id)
    if (totp?.enabledAt != null) {
      const ts = now()
      let okStep: number | null = null
      let usedRecovery = false
      const totpCode = body.totp?.trim()
      if (totpCode) {
        const check = verifyTotp(totp.secret, totpCode, ts, totp.lastUsedStep)
        if (check.ok) okStep = check.step
      }
      const recoveryInput = body.recoveryCode?.trim()
      if (okStep === null && recoveryInput) {
        usedRecovery = consumeRecoveryCode(
          db,
          user.id,
          hashToken(normalizeRecoveryCode(recoveryInput)),
          ts,
        )
      }
      if (okStep === null && !usedRecovery) {
        if (!totpCode && !recoveryInput) {
          return fail(
            reply,
            401,
            ERROR_CODES.twoFactorRequired,
            'Enter the 6-digit code from your authenticator app (or a recovery code).',
          )
        }
        emailLimiter.fail(emailBucket, ts)
        ipLimiter.fail(ipBucket, ts)
        return fail(
          reply,
          401,
          ERROR_CODES.invalidTwoFactor,
          'That two-factor code is incorrect or has expired.',
        )
      }
      if (okStep !== null) touchTotpStep(db, user.id, okStep, ts)
    }
    emailLimiter.reset(emailBucket)
    ipLimiter.reset(ipBucket)
    const kind: SessionKind = body.client ?? 'browser'
    const ts = now()
    const { session, token } = issueSession(user.id, kind, body.deviceName, ts)
    return sendAuth(req, reply, 200, user, session, token, kind)
  })

  app.post(`${API_PREFIX}/auth/logout`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    revokeSessionForUser(db, auth.session.id, auth.user.id, now())
    if (auth.transport === 'cookie') {
      reply.header('set-cookie', clearCookieFor(req, config))
    }
    return reply.send({ ok: true, data: { revoked: true } })
  })

  app.get(`${API_PREFIX}/auth/me`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    return reply.send({ ok: true, data: meData(auth.user, auth.session) })
  })

  // M8: active sessions (browser + device logins) with per-session revoke.
  app.get(`${API_PREFIX}/auth/sessions`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const sessions = listSessionsForUser(db, auth.user.id, now()).map((session) => ({
      ...serializeSession(session),
      current: session.id === auth.session.id,
    }))
    return reply.send({ ok: true, data: { sessions } })
  })

  app.delete(`${API_PREFIX}/auth/sessions/:id`, async (req, reply) => {
    const auth = requireAuth(req, reply, deps)
    if (!auth) return
    const id = (req.params as { id?: string }).id ?? ''
    if (id === auth.session.id) {
      return fail(
        reply,
        400,
        ERROR_CODES.validation,
        'Use sign out to end your current session.',
      )
    }
    const revoked = revokeSessionForUser(db, id, auth.user.id, now())
    if (revoked === 0) {
      return fail(reply, 404, ERROR_CODES.notFound, 'Session not found.')
    }
    return reply.send({ ok: true, data: { revoked: true as const } })
  })

  // ── Mail accounts, folders, messages (M1) ─────────────────────────────────
  const gateway = opts.gateway ?? new ImapflowGateway()
  const bodyCache =
    opts.bodyCache ??
    new MessageBodyService({
      db,
      config,
      gateway,
      now,
      log: (fields, message) => app.log.info(fields, message),
    })
  const scheduled =
    opts.scheduled ??
    new ScheduledSendService({
      db,
      gateway,
      dataDir: config.dataDir,
      now,
      sendRaw: opts.sendRaw,
      log: (fields, message) => app.log.info(fields, message),
    })
  registerMailRoutes(app, {
    db,
    config,
    now,
    gateway,
    bodyCache,
    engine: opts.engine,
    sendRaw: opts.sendRaw,
    scheduled,
    authDeps: deps,
  })
  registerFolderRoutes(app, {
    db,
    now,
    gateway,
    engine: opts.engine,
    authDeps: deps,
  })
  registerImportMailRoutes(app, { db, gateway, engine: opts.engine, authDeps: deps })
  registerFilterRoutes(app, { db, now, authDeps: deps })
  registerScheduledSendRoutes(app, { scheduled, now, authDeps: deps })

  // ── Push notifications / UnifiedPush (M4) ─────────────────────────────────
  const notifier =
    opts.notifier ??
    new PushNotifier({
      db,
      timeoutMs: config.pushTimeoutMs,
      publicUrl: config.publicUrl,
      timeZone: config.timeZone,
      log: (fields, message) => app.log.info(fields, message),
    })
  registerPushRoutes(app, { db, config, now, authDeps: deps, notifier })

  // ── User settings + contacts derived from history (M5) + ContactsX (M11) ──
  const contactsx = createContactsXClient({
    url: config.contactsxUrl,
    token: config.contactsxToken,
    timeoutMs: config.contactsxTimeoutMs,
    fetchImpl: opts.contactsxFetch,
  })
  registerSettingsRoutes(app, { db, now, authDeps: deps, contactsx })

  // ── M6: API tokens, templates, snoozing ────────────────────────────────────
  registerTokenRoutes(app, { db, now, authDeps: deps })
  registerTemplateRoutes(app, { db, now, authDeps: deps })
  registerUploadRoutes(app, { db, now, authDeps: deps, dataDir: config.dataDir })
  registerSnoozeRoutes(app, { db, now, gateway, engine: opts.engine, authDeps: deps })
  registerMfaRoutes(app, {
    db,
    now,
    config,
    authDeps: deps,
    issueBrowserLogin: (req, reply, user) => {
      const ts = now()
      const { session, token } = issueSession(user.id, 'browser', undefined, ts)
      reply.header(
        'set-cookie',
        serializeSessionCookie(token, {
          maxAgeSeconds: config.sessionTtlMs / 1000,
          secure: cookieShouldBeSecure(req.headers, config.publicUrl),
        }),
      )
      return authData(user, session)
    },
  })

  app.setNotFoundHandler((_req, reply) =>
    fail(reply, 404, ERROR_CODES.notFound, 'Not found.'),
  )

  return app
}

export { parseCookies }
