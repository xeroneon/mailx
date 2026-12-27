import { createHmac, randomBytes } from 'node:crypto'

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function base32Encode(buffer: Buffer): string {
  let bits = 0
  let value = 0
  let output = ''
  for (const byte of buffer) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31]
  return output
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '')
  let bits = 0
  let value = 0
  const bytes: number[] = []
  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char)
    if (index < 0) continue
    value = (value << 5) | index
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

export const TOTP_PERIOD_SECONDS = 30
export const TOTP_DIGITS = 6

export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20))
}

/** RFC 6238 TOTP at an explicit time step (30s since epoch). */
export function totpCode(secret: string, step: number): string {
  const key = base32Decode(secret)
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const digest = createHmac('sha1', key).update(counter).digest()
  const offset = digest[digest.length - 1]! & 0x0f
  const binary =
    ((digest[offset]! & 0x7f) << 24) |
    ((digest[offset + 1]! & 0xff) << 16) |
    ((digest[offset + 2]! & 0xff) << 8) |
    (digest[offset + 3]! & 0xff)
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, '0')
}

export function totpStep(nowMs: number): number {
  return Math.floor(nowMs / 1000 / TOTP_PERIOD_SECONDS)
}

/**
 * Verify a 6-digit TOTP (±1 step = ±30s clock skew) with replay protection
 * via `lastUsedStep`. Tower NTP is configured with four upstream servers
 * (see docs/DEPLOY.md M10 clock fix); the optional `skewSteps` window exists
 * only for diagnosing hosts with broken clocks.
 */
export function verifyTotp(
  secret: string,
  code: string,
  nowMs: number,
  lastUsedStep?: number | null,
  skewSteps = 1,
): { ok: true; step: number } | { ok: false } {
  const clean = code.replace(/\s+/g, '')
  if (!/^\d{6}$/.test(clean)) return { ok: false }
  const current = totpStep(nowMs)
  const window = Math.max(0, skewSteps)
  for (let offset = -window; offset <= window; offset += 1) {
    const step = current + offset
    if (step < 1) continue
    if (lastUsedStep != null && step <= lastUsedStep) continue
    const expected = totpCode(secret, step)
    // Constant-time comparison.
    let diff = 0
    for (let i = 0; i < expected.length; i += 1) {
      diff |= expected.charCodeAt(i) ^ clean.charCodeAt(i)
    }
    if (diff === 0) return { ok: true, step }
  }
  return { ok: false }
}

export function totpUri(secret: string, email: string, issuer = 'MailX'): string {
  return `otpauth://totp/${issuer}:${encodeURIComponent(email)}?secret=${secret}&issuer=${encodeURIComponent(
    issuer,
  )}&algorithm=SHA1&digits=${TOTP_DIGITS}&period=${TOTP_PERIOD_SECONDS}`
}

const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function generateRecoveryCodes(count = 8): string[] {
  const codes: string[] = []
  for (let index = 0; index < count; index += 1) {
    const bytes = randomBytes(10)
    let raw = ''
    for (const byte of bytes) raw += RECOVERY_ALPHABET[byte % RECOVERY_ALPHABET.length]
    codes.push(`${raw.slice(0, 5).toLowerCase()}-${raw.slice(5).toLowerCase()}`)
  }
  return codes
}

export function normalizeRecoveryCode(code: string): string {
  return code.toLowerCase().replace(/[^a-z0-9]/g, '')
}
