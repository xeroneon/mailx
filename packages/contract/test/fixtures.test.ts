import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { z } from 'zod'
import {
  accountsResponseSchema,
  accountResponseSchema,
  apiErrorEnvelopeSchema,
  authResponseSchema,
  foldersResponseSchema,
  healthResponseSchema,
  logoutResponseSchema,
  meResponseSchema,
  messageResponseSchema,
  messagesResponseSchema,
  syncResponseSchema,
} from '../src/schemas.ts'

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../fixtures/${name}.json`, import.meta.url)), 'utf8'))

const cases: Array<[string, z.ZodType]> = [
  ['health', healthResponseSchema],
  ['auth-browser', authResponseSchema],
  ['auth-device', authResponseSchema],
  ['me', meResponseSchema],
  ['logout', logoutResponseSchema],
  ['error', apiErrorEnvelopeSchema],
  ['account', accountResponseSchema],
  ['accounts', accountsResponseSchema],
  ['sync', syncResponseSchema],
  ['folders', foldersResponseSchema],
  ['messages', messagesResponseSchema],
  ['message', messageResponseSchema],
]

describe('contract fixtures', () => {
  for (const [name, schema] of cases) {
    it(`${name}.json matches its schema`, () => {
      const parsed = schema.safeParse(fixture(name))
      if (!parsed.success) console.error(parsed.error.issues)
      expect(parsed.success).toBe(true)
    })
  }

  it('browser auth responses never carry a token', () => {
    const data = authResponseSchema.parse(fixture('auth-browser'))
    expect(data.ok && data.data.token).toBeUndefined()
  })

  it('device auth responses carry the bearer token', () => {
    const data = authResponseSchema.parse(fixture('auth-device'))
    expect(data.ok && typeof data.data.token).toBe('string')
  })

  it('folder fixtures map Zoho server-side folders to their roles', () => {
    const data = foldersResponseSchema.parse(fixture('folders'))
    if (!data.ok) throw new Error('expected ok')
    expect(data.data.folders.map((f) => f.role)).toEqual([
      'inbox',
      'notification',
      'newsletter',
      'spam',
      'sent',
    ])
  })

  it('message summaries carry parsed addresses and flags', () => {
    const data = messageResponseSchema.parse(fixture('message'))
    if (!data.ok) throw new Error('expected ok')
    expect(data.data.message.from[0]?.email).toBe('noreply@clinic.example.com')
    expect(data.data.message.attachments[0]?.filename).toBe('visit-summary.pdf')
  })
})
