import type { AuthData } from '@mailx/contract'
import {
  API_PREFIX,
  ERROR_CODES,
  passkeyLoginOptionsRequestSchema,
  passkeyLoginVerifyRequestSchema,
  passkeyRegisterVerifyRequestSchema,
  totpDisableRequestSchema,
  totpEnableRequestSchema,
} from '@mailx/contract'
import {
  consumeRecoveryCode,
  consumeWebAuthnChallenge,
  countUnusedRecoveryCodes,
  createWebAuthnChallenge,
  createWebAuthnCredential,
  deleteWebAuthnCredential,
  disableTotp,
  enableTotp,
  findUserByEmail,
  findWebAuthnCredential,
  getTotp,
  listWebAuthnCredentials,
  replaceRecoveryCodes,
  touchTotpStep,
  upsertTotpSecret,
  type Db,
  type User,
} from '@mailx/db'
import { hashToken, newId, normalizeEmail, snippetOf } from '@mailx/core'
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { fail, requireAuth, type AuthDeps } from '../auth.ts'
import { parseBody } from '../body.ts'
import type { ApiConfig } from '../config.ts'
import {
  generateRecoveryCodes,
  generateTotpSecret,
  normalizeRecoveryCode,
  totpUri,
  verifyTotp,
} from '../mfa.ts'
import { iso } from '../serialize-util.ts'

export type MfaRouteDeps = {
  db: Db
  now: () => number
  config: ApiConfig
  authDeps: AuthDeps
  /** Create a browser session cookie + return auth data (used after passkey login). */
  issueBrowserLogin: (req: FastifyRequest, reply: FastifyReply, user: User) => AuthData
}

type Transport = 'usb' | 'nfc' | 'ble' | 'internal' | 'hybrid'

function transportList(value: string): Transport[] | undefined {
  if (!value) return undefined
  const allowed: Transport[] = ['usb', 'nfc', 'ble', 'internal', 'hybrid']
  const list = value
    .split(',')
    .map((item) => item.trim() as Transport)
    .filter((item) => allowed.includes(item))
  return list.length ? list : undefined
}

function rpConfig(config: ApiConfig): { rpID: string; origin: string } {
  const url = new URL(config.publicUrl)
  return { rpID: url.hostname, origin: url.origin }
}

export function registerMfaRoutes(app: FastifyInstance, deps: MfaRouteDeps): void {
  const { db, now, config } = deps
  const authUser = (req: FastifyRequest, reply: FastifyReply) => {
    const auth = requireAuth(req, reply, deps.authDeps)
    return auth ? auth.user : null
  }

  app.get(`${API_PREFIX}/auth/mfa`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const totp = getTotp(db, user.id)
    return reply.send({
      ok: true,
      data: {
        totpEnabled: totp?.enabledAt != null,
        recoveryCodesRemaining: countUnusedRecoveryCodes(db, user.id),
        passkeys: listWebAuthnCredentials(db, user.id).map((credential) => ({
          id: credential.id,
          name: credential.name,
          createdAt: iso(credential.createdAt),
          lastUsedAt: credential.lastUsedAt !== null ? iso(credential.lastUsedAt) : null,
        })),
      },
    })
  })

  app.post(`${API_PREFIX}/auth/2fa/setup`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const current = getTotp(db, user.id)
    if (current?.enabledAt != null) {
      return fail(reply, 409, ERROR_CODES.conflict, 'Two-factor authentication is already enabled.')
    }
    const secret = generateTotpSecret()
    upsertTotpSecret(db, { userId: user.id, secret, now: now() })
    return reply.send({
      ok: true,
      data: { secret, otpauthUri: totpUri(secret, user.email) },
    })
  })

  app.post(`${API_PREFIX}/auth/2fa/enable`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const parsed = parseBody(totpEnableRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Enter a 6-digit authenticator code.')
    }
    const totp = getTotp(db, user.id)
    if (!totp) return fail(reply, 400, ERROR_CODES.validation, 'Start 2FA setup first.')
    if (totp.enabledAt != null) {
      return fail(reply, 409, ERROR_CODES.conflict, 'Two-factor authentication is already enabled.')
    }
    const ts = now()
    const check = verifyTotp(totp.secret, parsed.data.code, ts)
    if (!check.ok) {
      return fail(reply, 400, ERROR_CODES.invalidTwoFactor, 'That code did not match. Check your authenticator app.')
    }
    enableTotp(db, user.id, ts)
    touchTotpStep(db, user.id, check.step, ts)
    const recoveryCodes = generateRecoveryCodes(8)
    replaceRecoveryCodes(
      db,
      user.id,
      recoveryCodes.map((code) => ({
        id: newId('rcv'),
        codeHash: hashToken(normalizeRecoveryCode(code)),
      })),
      ts,
    )
    return reply.send({ ok: true, data: { enabled: true as const, recoveryCodes } })
  })

  app.post(`${API_PREFIX}/auth/2fa/disable`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const parsed = parseBody(totpDisableRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Enter a current authenticator code.')
    }
    const totp = getTotp(db, user.id)
    if (!totp || totp.enabledAt == null) {
      return fail(reply, 400, ERROR_CODES.validation, 'Two-factor authentication is not enabled.')
    }
    const ts = now()
    const check = verifyTotp(totp.secret, parsed.data.code, ts)
    if (!check.ok) {
      const recoveryOk = consumeRecoveryCode(
        db,
        user.id,
        hashToken(normalizeRecoveryCode(parsed.data.code)),
        ts,
      )
      if (!recoveryOk) {
        return fail(reply, 400, ERROR_CODES.invalidTwoFactor, 'That code did not match.')
      }
    }
    disableTotp(db, user.id)
    return reply.send({ ok: true, data: { disabled: true as const } })
  })

  // ── Passkeys (WebAuthn, M10) ──────────────────────────────────────────────
  app.post(`${API_PREFIX}/auth/passkeys/register/options`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const { rpID } = rpConfig(config)
    const credentials = listWebAuthnCredentials(db, user.id)
    const options = await generateRegistrationOptions({
      rpName: 'MailX',
      rpID,
      userName: user.email,
      userID: new TextEncoder().encode(user.id),
      userDisplayName: user.displayName || user.email,
      attestationType: 'none',
      excludeCredentials: credentials.map((credential) => ({
        id: credential.credentialId,
        transports: transportList(credential.transports),
      })),
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'preferred',
      },
    })
    const challengeId = newId('pkc')
    const ts = now()
    createWebAuthnChallenge(db, {
      id: challengeId,
      userId: user.id,
      kind: 'register',
      challenge: options.challenge,
      expiresAt: ts + 5 * 60_000,
      now: ts,
    })
    return reply.send({
      ok: true,
      data: {
        challengeId,
        options: options as unknown as Record<string, unknown>,
      },
    })
  })

  app.post(`${API_PREFIX}/auth/passkeys/register/verify`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const parsed = parseBody(passkeyRegisterVerifyRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid passkey registration response.')
    }
    const ts = now()
    const challenge = consumeWebAuthnChallenge(db, parsed.data.challengeId, 'register', ts)
    if (!challenge || challenge.userId !== user.id) {
      return fail(reply, 400, ERROR_CODES.validation, 'Passkey challenge expired. Try again.')
    }
    const { rpID, origin } = rpConfig(config)
    let verification
    try {
      verification = await verifyRegistrationResponse({
        response: parsed.data.credential as unknown as RegistrationResponseJSON,
        expectedChallenge: challenge.challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: false,
      })
    } catch {
      return fail(reply, 400, ERROR_CODES.validation, 'Could not verify that passkey.')
    }
    if (!verification.verified) {
      return fail(reply, 400, ERROR_CODES.validation, 'Could not verify that passkey.')
    }
    const info = verification.registrationInfo
    const credentialId = info.credential.id
    if (findWebAuthnCredential(db, credentialId)) {
      return fail(reply, 409, ERROR_CODES.conflict, 'That passkey is already registered.')
    }
    const transports = (info.credential.transports ?? []).join(',')
    const name = snippetOf(parsed.data.name?.trim() || defaultPasskeyName(), 80) || 'Passkey'
    const created = createWebAuthnCredential(db, {
      id: newId('pk'),
      userId: user.id,
      credentialId,
      publicKey: Buffer.from(info.credential.publicKey).toString('base64url'),
      counter: info.credential.counter,
      transports,
      name,
      now: ts,
    })
    return reply.status(201).send({
      ok: true,
      data: {
        passkey: {
          id: created.id,
          name: created.name,
          createdAt: iso(created.createdAt),
          lastUsedAt: null,
        },
      },
    })
  })

  app.delete(`${API_PREFIX}/auth/passkeys/:id`, async (req, reply) => {
    const user = authUser(req, reply)
    if (!user) return
    const id = (req.params as { id?: string }).id ?? ''
    if (!deleteWebAuthnCredential(db, id, user.id)) {
      return fail(reply, 404, ERROR_CODES.notFound, 'Passkey not found.')
    }
    return reply.send({ ok: true, data: { deleted: true as const } })
  })

  app.post(`${API_PREFIX}/auth/passkeys/login/options`, async (req, reply) => {
    const parsed = parseBody(passkeyLoginOptionsRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Enter the email for your passkey account.')
    }
    const email = normalizeEmail(parsed.data.email)
    const user = findUserByEmail(db, email)
    const credentials = user && user.status === 'active' ? listWebAuthnCredentials(db, user.id) : []
    if (!user || credentials.length === 0) {
      return fail(reply, 400, ERROR_CODES.invalidCredentials, 'No passkey is registered for that account.')
    }
    const { rpID } = rpConfig(config)
    const options = await generateAuthenticationOptions({
      rpID,
      allowCredentials: credentials.map((credential) => ({
        id: credential.credentialId,
        transports: transportList(credential.transports),
      })),
      userVerification: 'preferred',
    })
    const challengeId = newId('pkc')
    const ts = now()
    createWebAuthnChallenge(db, {
      id: challengeId,
      userId: user.id,
      email,
      kind: 'authenticate',
      challenge: options.challenge,
      expiresAt: ts + 5 * 60_000,
      now: ts,
    })
    return reply.send({
      ok: true,
      data: { challengeId, options: options as unknown as Record<string, unknown> },
    })
  })

  app.post(`${API_PREFIX}/auth/passkeys/login/verify`, async (req, reply) => {
    const parsed = parseBody(passkeyLoginVerifyRequestSchema, req.body)
    if (!parsed.ok) {
      return fail(reply, 400, ERROR_CODES.validation, 'Invalid passkey sign-in response.')
    }
    const email = normalizeEmail(parsed.data.email)
    const ts = now()
    const challenge = consumeWebAuthnChallenge(db, parsed.data.challengeId, 'authenticate', ts)
    if (!challenge || challenge.email !== email) {
      return fail(reply, 401, ERROR_CODES.invalidCredentials, 'Passkey sign-in expired. Try again.')
    }
    const user = findUserByEmail(db, email)
    if (!user || user.status !== 'active') {
      return fail(reply, 403, ERROR_CODES.accountDisabled, 'This account is disabled.')
    }
    const credentialId = String(parsed.data.credential.id ?? '')
    const stored = credentialId ? findWebAuthnCredential(db, credentialId) : undefined
    if (!stored || stored.userId !== user.id) {
      return fail(reply, 401, ERROR_CODES.invalidCredentials, 'Passkey sign-in failed.')
    }
    const { rpID, origin } = rpConfig(config)
    let verification
    try {
      verification = await verifyAuthenticationResponse({
        response: parsed.data.credential as unknown as AuthenticationResponseJSON,
        expectedChallenge: challenge.challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        credential: {
          id: stored.credentialId,
          publicKey: new Uint8Array(Buffer.from(stored.publicKey, 'base64url')),
          counter: stored.counter,
          transports: transportList(stored.transports),
        },
        requireUserVerification: false,
      })
    } catch {
      return fail(reply, 401, ERROR_CODES.invalidCredentials, 'Passkey sign-in failed.')
    }
    if (!verification.verified) {
      return fail(reply, 401, ERROR_CODES.invalidCredentials, 'Passkey sign-in failed.')
    }
    db.prepare(
      'UPDATE webauthn_credentials SET counter = ?, last_used_at = ? WHERE credential_id = ?',
    ).run(verification.authenticationInfo.newCounter, ts, stored.credentialId)
    const data = deps.issueBrowserLogin(req, reply, user)
    return reply.send({ ok: true, data })
  })
}

function defaultPasskeyName(): string {
  return 'Passkey'
}
