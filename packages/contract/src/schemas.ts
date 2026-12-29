/**
 * MailX API contract (docs/PLAN.md §2). Source of truth for the `/api/v1`
 * JSON surface, shared by the API, the web app and the native Android client.
 * JSON fixtures under `fixtures/` are validated against these schemas in both
 * the TS and Kotlin test suites so the clients cannot drift.
 */
import { z } from 'zod'

export const API_VERSION = 'v1'
export const API_PREFIX = `/api/${API_VERSION}`

export const ERROR_CODES = {
  validation: 'validation_error',
  authRequired: 'auth_required',
  invalidCredentials: 'invalid_credentials',
  emailTaken: 'email_taken',
  signupDisabled: 'signup_disabled',
  accountDisabled: 'account_disabled',
  csrfRejected: 'csrf_rejected',
  notFound: 'not_found',
  forbidden: 'forbidden',
  conflict: 'conflict',
  upstreamError: 'upstream_error',
  rateLimited: 'rate_limited',
  twoFactorRequired: 'two_factor_required',
  invalidTwoFactor: 'invalid_two_factor',
  internal: 'internal_error',
} as const
export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES]

/** All timestamps in JSON are ISO-8601 UTC strings; DB stores unix ms. */
export const isoTimestampSchema = z.iso.datetime()

// ── Envelopes ────────────────────────────────────────────────────────────────
export const apiErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  details: z.record(z.string(), z.unknown()).optional(),
})
export const apiErrorEnvelopeSchema = z.object({
  ok: z.literal(false),
  error: apiErrorSchema,
})
export const okEnvelope = <T extends z.ZodType>(data: T) =>
  z.object({ ok: z.literal(true), data })

// ── Health ───────────────────────────────────────────────────────────────────
export const healthDataSchema = z.object({
  name: z.literal('mailx'),
  version: z.string(),
  status: z.literal('ok'),
  /** Server clock (M8) — lets clients/watchdogs compare against lastSyncAt without clock skew. */
  time: isoTimestampSchema,
})
export const healthResponseSchema = okEnvelope(healthDataSchema)

// ── Identity ─────────────────────────────────────────────────────────────────
export const userRoleSchema = z.enum(['admin', 'user'])
export const publicUserSchema = z.object({
  id: z.string(),
  email: z.string(),
  displayName: z.string(),
  role: userRoleSchema,
  createdAt: isoTimestampSchema,
})

export const clientKindSchema = z.enum(['browser', 'device'])

export const sessionInfoSchema = z.object({
  id: z.string(),
  kind: clientKindSchema,
  deviceName: z.string().nullable(),
  createdAt: isoTimestampSchema,
  lastUsedAt: isoTimestampSchema,
  expiresAt: isoTimestampSchema,
})

// ── Auth requests ────────────────────────────────────────────────────────────
export const signupRequestSchema = z.object({
  email: z.string().min(3).max(254),
  password: z.string().min(1).max(200),
  displayName: z.string().max(80).optional(),
  client: clientKindSchema.optional(),
  deviceName: z.string().max(80).optional(),
})
export const loginRequestSchema = z.object({
  email: z.string().min(3).max(254),
  password: z.string().min(1).max(200),
  client: clientKindSchema.optional(),
  deviceName: z.string().max(80).optional(),
  /** M10: 6-digit TOTP code or one-time recovery code when 2FA is enabled. */
  totp: z.string().max(20).optional(),
  recoveryCode: z.string().max(40).optional(),
})

// ── Auth responses ───────────────────────────────────────────────────────────
export const authDataSchema = z.object({
  user: publicUserSchema,
  session: sessionInfoSchema,
  /** Present once for `client: "device"` logins only; never for browser logins. */
  token: z.string().optional(),
})
export const authResponseSchema = okEnvelope(authDataSchema)

export const meDataSchema = z.object({
  user: publicUserSchema,
  session: sessionInfoSchema,
})
export const meResponseSchema = okEnvelope(meDataSchema)

export const logoutResponseSchema = okEnvelope(z.object({ revoked: z.literal(true) }))

export const sessionListEntrySchema = sessionInfoSchema.extend({
  current: z.boolean(),
})
export const sessionsResponseSchema = okEnvelope(
  z.object({ sessions: z.array(sessionListEntrySchema) }),
)

// ── Mail: addresses & messages ───────────────────────────────────────────────
export const addressSchema = z.object({
  name: z.string(),
  email: z.string(),
})

export const folderRoleSchema = z.enum([
  'inbox',
  'sent',
  'drafts',
  'trash',
  'spam',
  'archive',
  'snooze',
  'notification',
  'newsletter',
  'templates',
  'other',
])

export const mailFolderSchema = z.object({
  id: z.string(),
  name: z.string(),
  path: z.string(),
  role: folderRoleSchema,
  delimiter: z.string(),
  specialUse: z.string().nullable(),
  unreadCount: z.number().int().nonnegative(),
  totalCount: z.number().int().nonnegative(),
  lastSyncedAt: isoTimestampSchema.nullable(),
})

export const mailAccountSchema = z.object({
  id: z.string(),
  provider: z.literal('zoho'),
  email: z.string(),
  displayName: z.string(),
  imapHost: z.string(),
  imapPort: z.number().int(),
  smtpHost: z.string(),
  smtpPort: z.number().int(),
  lastSyncAt: isoTimestampSchema.nullable(),
  lastSyncError: z.string().nullable(),
  createdAt: isoTimestampSchema,
})

export const connectAccountRequestSchema = z.object({
  email: z.string().min(3).max(254),
  password: z.string().min(1).max(200),
  displayName: z.string().max(80).optional(),
})

export const readMessageRequestSchema = z.object({
  read: z.boolean().optional(),
})

export const attachmentSchema = z.object({
  id: z.string(),
  filename: z.string(),
  contentType: z.string(),
  sizeBytes: z.number().int().nonnegative(),
})

export const messageSummarySchema = z.object({
  id: z.string(),
  folderId: z.string(),
  uid: z.number().int(),
  messageId: z.string().nullable(),
  threadId: z.string().nullable(),
  subject: z.string(),
  from: z.array(addressSchema),
  to: z.array(addressSchema),
  date: isoTimestampSchema,
  snippet: z.string(),
  seen: z.boolean(),
  starred: z.boolean(),
  flagged: z.boolean(),
  hasAttachments: z.boolean(),
  sizeBytes: z.number().int().nonnegative(),
})

export const messageDetailSchema = messageSummarySchema.extend({
  cc: z.array(addressSchema),
  bodyText: z.string().nullable(),
  bodyHtml: z.string().nullable(),
  attachments: z.array(attachmentSchema),
})

// ── Mail responses (M1+) ─────────────────────────────────────────────────────
export const accountResponseSchema = okEnvelope(z.object({ account: mailAccountSchema }))
export const accountsResponseSchema = okEnvelope(z.object({ accounts: z.array(mailAccountSchema) }))
export const foldersResponseSchema = okEnvelope(z.object({ folders: z.array(mailFolderSchema) }))
export const messagesResponseSchema = okEnvelope(
  z.object({
    items: z.array(messageSummarySchema),
    total: z.number().int().nonnegative(),
    /** Opaque cursor for the next page; null when this is the last page. */
    nextCursor: z.string().nullable().optional(),
  }),
)
export const messageResponseSchema = okEnvelope(z.object({ message: messageDetailSchema }))
export const syncResponseSchema = okEnvelope(
  z.object({ started: z.boolean(), syncing: z.boolean() }),
)

// ── Send + threads (M2) ─────────────────────────────────────────────────────
const addressListInputSchema = z.union([
  z.string().min(3).max(4000),
  z.array(z.string().min(3).max(400)).min(1).max(50),
])

/** M7: uploaded attachment referenced by an outgoing send or draft. */
export const uploadAttachmentInputSchema = z.object({
  uploadId: z.string().min(1).max(80),
  /** M10: inline content-id — attaches as inline and rewrites `<img src="cid:...">`. */
  contentId: z.string().min(1).max(120).optional(),
})

export const sendMessageRequestSchema = z.object({
  accountId: z.string().min(1).max(64),
  to: addressListInputSchema,
  cc: addressListInputSchema.optional(),
  bcc: addressListInputSchema.optional(),
  subject: z.string().max(500).optional(),
  text: z.string().max(200_000),
  /** M10: sanitized rich HTML body (optional; text remains the fallback). */
  html: z.string().max(500_000).optional(),
  attachments: z.array(uploadAttachmentInputSchema).max(5).optional(),
  inReplyTo: z.string().max(1000).optional(),
  references: z.array(z.string().max(1000)).max(50).optional(),
  /** Existing Zoho Drafts Message-ID to remove after a successful send. */
  draftMessageId: z.string().max(500).optional(),
  /** M10: queue instead of sending immediately (scheduled send / undo-send). */
  scheduledAt: isoTimestampSchema.optional(),
  undoSeconds: z.number().int().min(1).max(300).optional(),
})

export const scheduledSendSchema = z.object({
  id: z.string(),
  accountId: z.string(),
  subject: z.string(),
  recipients: z.array(z.string()),
  scheduledFor: isoTimestampSchema,
  status: z.enum(['pending', 'sending', 'sent', 'failed', 'cancelled']),
  attempts: z.number().int().nonnegative(),
  lastError: z.string().nullable(),
  createdAt: isoTimestampSchema,
})

export const sendMessageResponseSchema = okEnvelope(
  z.union([
    z.object({ sent: z.literal(true), savedToSent: z.boolean() }),
    z.object({
      sent: z.literal(false),
      scheduled: z.literal(true),
      scheduledId: z.string(),
      scheduledFor: isoTimestampSchema,
      /** Present for undo-send; lets clients avoid trusting skewed device clocks. */
      undoSeconds: z.number().int().min(1).max(300).optional(),
    }),
  ]),
)

export const saveDraftRequestSchema = z.object({
  accountId: z.string().min(1).max(64),
  /** Existing draft's RFC Message-ID when updating a draft; omit for new. */
  messageId: z.string().max(500).optional(),
  to: addressListInputSchema.optional(),
  cc: addressListInputSchema.optional(),
  bcc: addressListInputSchema.optional(),
  subject: z.string().max(500).optional(),
  text: z.string().max(200_000),
  attachments: z.array(uploadAttachmentInputSchema).max(5).optional(),
})

export const saveDraftResponseSchema = okEnvelope(
  z.object({ saved: z.literal(true), messageId: z.string(), replaced: z.boolean() }),
)

export const deleteDraftResponseSchema = okEnvelope(
  z.object({ deleted: z.literal(true), removed: z.number().int().nonnegative() }),
)

export const updateFlagsRequestSchema = z
  .object({
    seen: z.boolean().optional(),
    starred: z.boolean().optional(),
    flagged: z.boolean().optional(),
  })
  .refine((value) => value.seen !== undefined || value.starred !== undefined || value.flagged !== undefined, {
    message: 'Provide at least one of seen, starred, flagged.',
  })

export const moveMessageRequestSchema = z.object({
  folderId: z.string().min(1).max(64),
})

export const moveMessageResponseSchema = okEnvelope(
  z.object({ moved: z.literal(true), folderId: z.string() }),
)

export const deleteMessageResponseSchema = okEnvelope(
  z.object({ deleted: z.literal(true), trashed: z.boolean() }),
)

export const bulkMessageActionSchema = z.enum([
  'archive',
  'trash',
  'read',
  'unread',
  'star',
  'unstar',
])

export const bulkMessagesRequestSchema = z.object({
  ids: z.array(z.string().min(1).max(64)).min(1).max(100),
  action: bulkMessageActionSchema,
})

export const bulkMessagesResponseSchema = okEnvelope(
  z.object({ updated: z.number().int().nonnegative(), failed: z.number().int().nonnegative() }),
)

const quietTimeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM (24-hour).')

export const pushSettingsResponseSchema = okEnvelope(
  z.object({
    settings: z.object({
      enabled: z.boolean(),
      quietStart: z.string(),
      quietEnd: z.string(),
      endpointCount: z.number().int().nonnegative(),
      timezone: z.string(),
    }),
  }),
)

export const updatePushSettingsRequestSchema = z
  .object({
    enabled: z.boolean().optional(),
    quietStart: quietTimeSchema.optional(),
    quietEnd: quietTimeSchema.optional(),
  })
  .refine(
    (value) =>
      value.enabled !== undefined || value.quietStart !== undefined || value.quietEnd !== undefined,
    { message: 'Provide enabled, quietStart or quietEnd.' },
  )

export const registerPushRequestSchema = z.object({
  endpoint: z.string().url().max(2048),
  instance: z.string().min(1).max(120),
  deviceName: z.string().max(120).optional(),
})

export const registerPushResponseSchema = okEnvelope(
  z.object({ registered: z.literal(true), endpointCount: z.number().int().nonnegative() }),
)

export const testPushResponseSchema = okEnvelope(
  z.object({ sent: z.number().int().nonnegative(), failed: z.number().int().nonnegative() }),
)

export const searchResponseSchema = okEnvelope(
  z.object({
    items: z.array(messageSummarySchema),
    total: z.number().int().nonnegative(),
    nextCursor: z.string().nullable().optional(),
  }),
)

/** M7: staged outgoing attachment upload metadata. */
export const uploadedAttachmentSchema = z.object({
  id: z.string(),
  filename: z.string(),
  contentType: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  createdAt: isoTimestampSchema,
})

export const uploadResponseSchema = okEnvelope(
  z.object({ upload: uploadedAttachmentSchema }),
)

export type UploadedAttachment = z.infer<typeof uploadedAttachmentSchema>
export type UploadAttachmentInput = z.infer<typeof uploadAttachmentInputSchema>

export const themePreferenceSchema = z.enum(['system', 'dark', 'light'])

export const userSettingsSchema = z.object({
  signature: z.string(),
  theme: themePreferenceSchema,
})

export const settingsResponseSchema = okEnvelope(
  z.object({ settings: userSettingsSchema }),
)

export const updateSettingsRequestSchema = z
  .object({
    signature: z.string().max(10_000).optional(),
    theme: themePreferenceSchema.optional(),
  })
  .refine((value) => value.signature !== undefined || value.theme !== undefined, {
    message: 'Provide signature or theme.',
  })

export const contactSchema = z.object({
  name: z.string(),
  email: z.string(),
  count: z.number().int().nonnegative(),
})

export const contactsResponseSchema = okEnvelope(
  z.object({ contacts: z.array(contactSchema) }),
)
export const addContactRequestSchema = z.object({
  email: z.string().trim().min(3).max(254),
  name: z.string().trim().max(160).optional(),
})
export const addContactResponseSchema = okEnvelope(
  z.object({ contact: contactSchema, created: z.boolean() }),
)
export const contactUsedRequestSchema = z.object({
  email: z.string().trim().min(3).max(254),
})
export const contactUsedResponseSchema = okEnvelope(
  z.object({ updated: z.number().int().nonnegative() }),
)

export type ThemePreference = z.infer<typeof themePreferenceSchema>
export type UserSettings = z.infer<typeof userSettingsSchema>
export type UserSettingsData = z.infer<typeof settingsResponseSchema>['data']
export type UpdateSettingsInput = z.infer<typeof updateSettingsRequestSchema>
export type Contact = z.infer<typeof contactSchema>
export type ContactsData = z.infer<typeof contactsResponseSchema>['data']
export type AddContactInput = z.infer<typeof addContactRequestSchema>
export type AddContactData = z.infer<typeof addContactResponseSchema>['data']
export type ContactUsedInput = z.infer<typeof contactUsedRequestSchema>
export type ContactUsedData = z.infer<typeof contactUsedResponseSchema>['data']

// ── M6: API tokens, templates, snooze, export/import ─────────────────────────
export const apiTokenScopeSchema = z.enum(['full', 'read_only'])

export const apiTokenSchema = z.object({
  id: z.string(),
  name: z.string(),
  prefix: z.string(),
  scope: apiTokenScopeSchema,
  createdAt: isoTimestampSchema,
  lastUsedAt: isoTimestampSchema.nullable(),
  expiresAt: isoTimestampSchema.nullable(),
  revokedAt: isoTimestampSchema.nullable(),
})

export const apiTokensResponseSchema = okEnvelope(
  z.object({ tokens: z.array(apiTokenSchema) }),
)

export const createApiTokenRequestSchema = z.object({
  name: z.string().trim().min(1).max(80),
  scope: apiTokenScopeSchema.optional(),
  expiresInDays: z.number().int().min(1).max(365).optional(),
})

export const createApiTokenResponseSchema = okEnvelope(
  z.object({ token: apiTokenSchema, plainToken: z.string() }),
)

export const revokeApiTokenResponseSchema = okEnvelope(
  z.object({ revoked: z.literal(true) }),
)

export const templateSchema = z.object({
  id: z.string(),
  name: z.string(),
  subject: z.string(),
  body: z.string(),
  createdAt: isoTimestampSchema,
  updatedAt: isoTimestampSchema,
})

export const templatesResponseSchema = okEnvelope(
  z.object({ templates: z.array(templateSchema) }),
)

export const templateResponseSchema = okEnvelope(z.object({ template: templateSchema }))

export const createTemplateRequestSchema = z.object({
  name: z.string().trim().min(1).max(120),
  subject: z.string().max(500).optional(),
  body: z.string().max(20_000).optional(),
})

export const updateTemplateRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    subject: z.string().max(500).optional(),
    body: z.string().max(20_000).optional(),
  })
  .refine((value) => value.name !== undefined || value.subject !== undefined || value.body !== undefined, {
    message: 'Provide name, subject or body.',
  })

export const deleteTemplateResponseSchema = okEnvelope(
  z.object({ deleted: z.literal(true) }),
)

export const snoozeMessageRequestSchema = z
  .object({
    minutes: z.number().int().min(1).max(525_600).optional(),
    until: isoTimestampSchema.optional(),
  })
  .refine((value) => (value.minutes !== undefined) !== (value.until !== undefined), {
    message: 'Provide either minutes or an until timestamp.',
  })

export const snoozeMessageResponseSchema = okEnvelope(
  z.object({ snoozed: z.literal(true), snoozeUntil: isoTimestampSchema }),
)

export const unsnoozeMessageResponseSchema = okEnvelope(
  z.object({ returned: z.literal(true), folderId: z.string().nullable() }),
)

export const snoozesResponseSchema = okEnvelope(
  z.object({
    snoozes: z.array(
      z.object({
        id: z.string(),
        rfcMessageId: z.string(),
        returnPath: z.string(),
        subject: z.string(),
        snoozeUntil: isoTimestampSchema,
        attempts: z.number().int().nonnegative(),
        lastError: z.string().nullable(),
        failed: z.boolean(),
      }),
    ),
  }),
)

export const exportDataResponseSchema = okEnvelope(
  z.object({
    exportedAt: isoTimestampSchema,
    settings: userSettingsSchema,
    templates: z.array(
      z.object({ name: z.string(), subject: z.string(), body: z.string() }),
    ),
  }),
)

export const importDataRequestSchema = z.object({
  settings: updateSettingsRequestSchema.optional(),
  templates: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(120),
        subject: z.string().max(500).optional(),
        body: z.string().max(20_000).optional(),
      }),
    )
    .max(100)
    .optional(),
})

export const importDataResponseSchema = okEnvelope(
  z.object({
    settingsUpdated: z.boolean(),
    templatesImported: z.number().int().nonnegative(),
  }),
)

export type ApiToken = z.infer<typeof apiTokenSchema>
export type Template = z.infer<typeof templateSchema>
export type CreateTemplateInput = z.infer<typeof createTemplateRequestSchema>
export type UpdateTemplateInput = z.infer<typeof updateTemplateRequestSchema>
export type SnoozeMessageData = z.infer<typeof snoozeMessageResponseSchema>['data']
export type UnsnoozeMessageData = z.infer<typeof unsnoozeMessageResponseSchema>['data']
export type SnoozeMessageInput = z.infer<typeof snoozeMessageRequestSchema>
export type ExportData = z.infer<typeof exportDataResponseSchema>['data']
export type ImportDataInput = z.infer<typeof importDataRequestSchema>

// ── M10: folders, filters, scheduled sends, 2FA/passkeys, mbox import ───────
export const createFolderRequestSchema = z.object({
  accountId: z.string().min(1).max(64),
  name: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .regex(/^[^/\\]+$/, 'Folder name cannot contain slashes.'),
})
export const createFolderResponseSchema = okEnvelope(
  z.object({ created: z.literal(true), folderId: z.string().nullable() }),
)

const filterFieldsSchema = z.object({
  name: z.string().trim().max(120).optional(),
  accountId: z.string().min(1).max(64).nullable().optional(),
  fromContains: z.string().trim().max(200).optional(),
  subjectContains: z.string().trim().max(200).optional(),
  actionMoveToPath: z.string().trim().max(500).nullable().optional(),
  actionMarkRead: z.boolean().optional(),
  actionStar: z.boolean().optional(),
  actionTrash: z.boolean().optional(),
  enabled: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(1000).optional(),
})
export const createFilterRequestSchema = filterFieldsSchema
export const updateFilterRequestSchema = filterFieldsSchema.partial()
export const filterSchema = z.object({
  id: z.string(),
  accountId: z.string().nullable(),
  name: z.string(),
  fromContains: z.string(),
  subjectContains: z.string(),
  actionMoveToPath: z.string().nullable(),
  actionMarkRead: z.boolean(),
  actionStar: z.boolean(),
  actionTrash: z.boolean(),
  enabled: z.boolean(),
  sortOrder: z.number().int(),
  createdAt: isoTimestampSchema,
  updatedAt: isoTimestampSchema,
})
export const filtersResponseSchema = okEnvelope(z.object({ filters: z.array(filterSchema) }))
export const filterResponseSchema = okEnvelope(z.object({ filter: filterSchema }))
export const deleteFilterResponseSchema = okEnvelope(z.object({ deleted: z.literal(true) }))

export const scheduledSendsResponseSchema = okEnvelope(
  z.object({ sends: z.array(scheduledSendSchema) }),
)
export const cancelScheduledSendResponseSchema = okEnvelope(
  z.object({ cancelled: z.literal(true) }),
)
export const retryScheduledSendResponseSchema = okEnvelope(
  z.object({ scheduled: z.literal(true), scheduledFor: isoTimestampSchema }),
)

export const mfaStatusResponseSchema = okEnvelope(
  z.object({
    totpEnabled: z.boolean(),
    recoveryCodesRemaining: z.number().int().nonnegative(),
    passkeys: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        createdAt: isoTimestampSchema,
        lastUsedAt: isoTimestampSchema.nullable(),
      }),
    ),
  }),
)
export const totpSetupResponseSchema = okEnvelope(
  z.object({ secret: z.string(), otpauthUri: z.string() }),
)
export const totpEnableRequestSchema = z.object({ code: z.string().min(6).max(20) })
export const totpEnableResponseSchema = okEnvelope(
  z.object({ enabled: z.literal(true), recoveryCodes: z.array(z.string()) }),
)
export const totpDisableRequestSchema = z.object({ code: z.string().min(6).max(20) })
export const totpDisableResponseSchema = okEnvelope(z.object({ disabled: z.literal(true) }))

export const passkeyRegisterOptionsResponseSchema = okEnvelope(
  z.object({ challengeId: z.string(), options: z.record(z.string(), z.unknown()) }),
)
export const passkeyRegisterVerifyRequestSchema = z.object({
  challengeId: z.string().min(1).max(80),
  credential: z.record(z.string(), z.unknown()),
  name: z.string().trim().max(80).optional(),
})
export const passkeySchema = z.object({
  id: z.string(),
  name: z.string(),
  createdAt: isoTimestampSchema,
  lastUsedAt: isoTimestampSchema.nullable(),
})
export const passkeyRegisterVerifyResponseSchema = okEnvelope(
  z.object({ passkey: passkeySchema }),
)
export const passkeyLoginOptionsRequestSchema = z.object({
  email: z.string().min(3).max(254),
})
export const passkeyLoginOptionsResponseSchema = okEnvelope(
  z.object({ challengeId: z.string(), options: z.record(z.string(), z.unknown()) }),
)
export const passkeyLoginVerifyRequestSchema = z.object({
  email: z.string().min(3).max(254),
  challengeId: z.string().min(1).max(80),
  credential: z.record(z.string(), z.unknown()),
})
export const passkeyLoginVerifyResponseSchema = okEnvelope(authDataSchema)
export const deletePasskeyResponseSchema = okEnvelope(z.object({ deleted: z.literal(true) }))

export const importMailRequestSchema = z.object({
  uploadId: z.string().min(1).max(80),
  accountId: z.string().min(1).max(64),
  folderId: z.string().min(1).max(64).optional(),
})
export const importMailResponseSchema = okEnvelope(
  z.object({
    imported: z.number().int().nonnegative(),
    failed: z.number().int().nonnegative(),
    folderId: z.string(),
    errors: z.array(z.string()).max(10),
  }),
)

export type MailFilter = z.infer<typeof filterSchema>
export type CreateFilterInput = z.infer<typeof createFilterRequestSchema>
export type UpdateFilterInput = z.infer<typeof updateFilterRequestSchema>
export type ScheduledSend = z.infer<typeof scheduledSendSchema>
export type MfaStatusData = z.infer<typeof mfaStatusResponseSchema>['data']
export type PasskeyInfo = z.infer<typeof passkeySchema>
export type ImportMailData = z.infer<typeof importMailResponseSchema>['data']

export const threadResponseSchema = okEnvelope(
  z.object({ items: z.array(messageSummarySchema) }),
)

// ── Inferred types (shared by API, web and tests) ────────────────────────────
export type SendMessageInput = z.infer<typeof sendMessageRequestSchema>
export type SendMessageData = z.infer<typeof sendMessageResponseSchema>['data']
export type SaveDraftInput = z.infer<typeof saveDraftRequestSchema>
export type SaveDraftData = z.infer<typeof saveDraftResponseSchema>['data']
export type ThreadData = z.infer<typeof threadResponseSchema>['data']
export type SearchData = z.infer<typeof searchResponseSchema>['data']
export type UpdateFlagsInput = z.infer<typeof updateFlagsRequestSchema>
export type MoveMessageInput = z.infer<typeof moveMessageRequestSchema>
export type BulkMessagesInput = z.infer<typeof bulkMessagesRequestSchema>
export type PushSettingsData = z.infer<typeof pushSettingsResponseSchema>['data']
export type UpdatePushSettingsInput = z.infer<typeof updatePushSettingsRequestSchema>
export type RegisterPushInput = z.infer<typeof registerPushRequestSchema>
export type HealthData = z.infer<typeof healthDataSchema>
export type PublicUser = z.infer<typeof publicUserSchema>
export type SessionInfo = z.infer<typeof sessionInfoSchema>
export type AuthData = z.infer<typeof authDataSchema>
export type MeData = z.infer<typeof meDataSchema>
export type FolderRole = z.infer<typeof folderRoleSchema>
export type MailFolder = z.infer<typeof mailFolderSchema>
export type MailAccount = z.infer<typeof mailAccountSchema>
export type ConnectAccountInput = z.infer<typeof connectAccountRequestSchema>
export type MessageSummary = z.infer<typeof messageSummarySchema>
export type MessageDetail = z.infer<typeof messageDetailSchema>
export type Attachment = z.infer<typeof attachmentSchema>
