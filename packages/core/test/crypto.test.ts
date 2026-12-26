import { describe, expect, it } from 'vitest'
import { hashPassword, hashToken, newSessionToken, verifyPassword } from '../src/crypto.ts'
import { newId } from '../src/ids.ts'
import {
  displayNameFromEmail,
  isValidEmail,
  normalizeEmail,
  validateDisplayName,
  validatePassword,
} from '../src/validation.ts'

describe('crypto', () => {
  it('hashes and verifies passwords with a per-password salt', () => {
    const a = hashPassword('correct horse battery staple')
    const b = hashPassword('correct horse battery staple')
    expect(a).not.toBe(b)
    expect(verifyPassword('correct horse battery staple', a)).toBe(true)
    expect(verifyPassword('wrong', a)).toBe(false)
    expect(verifyPassword('correct horse battery staple', 'nonsense')).toBe(false)
  })

  it('mints opaque prefixed session tokens and stores only hashes', () => {
    const token = newSessionToken()
    expect(token.startsWith('mxs_')).toBe(true)
    expect(token.length).toBeGreaterThan(40)
    expect(hashToken(token)).toHaveLength(64)
    expect(hashToken(token)).not.toBe(token)
    expect(newId('usr')).toMatch(/^usr_[0-9a-f]{32}$/)
  })
})

describe('account validation', () => {
  it('normalizes and validates emails', () => {
    expect(normalizeEmail('  Xeroneon@Xeroneon.dev ')).toBe('xeroneon@xeroneon.dev')
    expect(isValidEmail('xeroneon@xeroneon.dev')).toBe(true)
    expect(isValidEmail('nope')).toBe(false)
    expect(isValidEmail('a@b')).toBe(false)
    expect(isValidEmail('a b@c.com')).toBe(false)
    expect(isValidEmail('a@b..com')).toBe(false)
  })

  it('validates passwords and display names', () => {
    expect(validatePassword('1234567').ok).toBe(false)
    expect(validatePassword('12345678').ok).toBe(true)
    expect(validateDisplayName('  ').ok).toBe(false)
    expect(validateDisplayName(' Xeroneon ')).toEqual({ ok: true, value: 'Xeroneon' })
    expect(displayNameFromEmail('xeroneon@xeroneon.dev')).toBe('xeroneon')
    expect(displayNameFromEmail('jane.doe@x.com')).toBe('jane doe')
  })
})
