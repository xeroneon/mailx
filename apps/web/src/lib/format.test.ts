import { describe, expect, it } from 'vitest'
import { formatBytes, formatRelative, formatShortDate, initialsFromName } from './format'

describe('format helpers', () => {
  it('formats byte sizes', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1023)).toBe('1023 B')
    expect(formatBytes(1024)).toBe('1 KB')
    expect(formatBytes(5 * 1024 * 1024)).toBe('5 MB')
    expect(formatBytes(1536)).toBe('1.5 KB')
  })

  it('derives initials from names', () => {
    expect(initialsFromName('Xeroneon')).toBe('XE')
    expect(initialsFromName('Jane Doe')).toBe('JD')
    expect(initialsFromName('  ')).toBe('?')
  })

  it('shows a time for today and a month/day otherwise', () => {
    const now = new Date('2026-12-25T20:00:00Z').getTime()
    const sameDay = new Date('2026-12-25T10:00:00Z').getTime()
    const otherDay = new Date('2026-12-20T10:00:00Z').getTime()
    expect(formatShortDate(sameDay, now)).not.toBe(formatShortDate(otherDay, now))
  })

  it('formats relative sync times', () => {
    const now = Date.UTC(2026, 11, 25, 20, 0, 0)
    expect(formatRelative(null, now)).toBe('never')
    expect(formatRelative(new Date(now - 10_000).toISOString(), now)).toBe('just now')
    expect(formatRelative(new Date(now - 5 * 60_000).toISOString(), now)).toBe('5m ago')
    expect(formatRelative(new Date(now - 3 * 3600_000).toISOString(), now)).toBe('3h ago')
    expect(formatRelative(new Date(now - 2 * 86400_000).toISOString(), now)).toBe('2d ago')
  })
})
