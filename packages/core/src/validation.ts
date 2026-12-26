/** Pure account-input validation (docs/PLAN.md §2, same rules as DriveX). */

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

/** Deliberately forgiving: one @, a dot in the domain, no spaces. */
export function isValidEmail(email: string): boolean {
  if (email.length < 3 || email.length > 254) return false
  if (/\s/.test(email)) return false
  const at = email.indexOf('@')
  if (at <= 0 || at !== email.lastIndexOf('@')) return false
  const domain = email.slice(at + 1)
  if (!domain.includes('.') || domain.startsWith('.') || domain.endsWith('.')) return false
  return !domain.includes('..')
}

export function displayNameFromEmail(email: string): string {
  const local = email.split('@')[0] ?? email
  const cleaned = local.split(/[._+-]/).filter(Boolean).join(' ')
  return cleaned.length > 0 ? cleaned.slice(0, 80) : 'MailX user'
}

export type ValidationResult = { ok: true; value: string } | { ok: false; reason: string }

export function validatePassword(password: string): ValidationResult {
  if (password.length < 8) return { ok: false, reason: 'Password must be at least 8 characters.' }
  if (password.length > 200) return { ok: false, reason: 'Password is too long.' }
  return { ok: true, value: password }
}

export function validateDisplayName(name: string): ValidationResult {
  const value = name.trim()
  if (value.length < 1) return { ok: false, reason: 'Display name cannot be empty.' }
  if (value.length > 80) return { ok: false, reason: 'Display name must be 80 characters or fewer.' }
  return { ok: true, value }
}
