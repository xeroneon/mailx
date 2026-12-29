import type {
  CreateFilterInput,
  ImportMailData,
  MailAccount,
  MailFilter,
  MailFolder,
  MeData,
  MessageDetail,
  MessageSummary,
  MfaStatusData,
  PasskeyInfo,
  SaveDraftInput,
  ScheduledSend,
  SendMessageInput,
  UpdateFilterInput,
} from '@mailx/contract'

export class ApiError extends Error {
  code: string
  status: number

  constructor(message: string, code: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
  }
}

type ApiEnvelope<T> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string; details?: Record<string, unknown> } }

/** Same-origin `/api/v1` call with the HttpOnly session cookie. */
export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  if (init.body !== undefined) headers.set('Content-Type', 'application/json')

  const response = await fetch(path, {
    credentials: 'include',
    ...init,
    headers,
  })

  let envelope: ApiEnvelope<T> | null = null
  try {
    envelope = (await response.json()) as ApiEnvelope<T>
  } catch {
    envelope = null
  }

  if (!response.ok || !envelope || !envelope.ok) {
    const error = envelope && !envelope.ok ? envelope.error : undefined
    throw new ApiError(
      error?.message ?? `Request failed (${response.status})`,
      error?.code ?? 'http_error',
      response.status,
    )
  }
  return envelope.data
}

export const apiMe = () => apiRequest<MeData>('/api/v1/auth/me')

export const apiLogin = (input: {
  email: string
  password: string
  totp?: string
  recoveryCode?: string
}) =>
  apiRequest<unknown>('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ ...input, client: 'browser' }),
  })

export const apiSignup = (input: { email: string; password: string; displayName?: string }) =>
  apiRequest<unknown>('/api/v1/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ ...input, client: 'browser' }),
  })

export const apiLogout = () => apiRequest<{ revoked: boolean }>('/api/v1/auth/logout', { method: 'POST' })

// ── Mail (M1) ────────────────────────────────────────────────────────────────
export const apiAccounts = () => apiRequest<{ accounts: MailAccount[] }>('/api/v1/accounts')

export const apiConnectAccount = (input: { email: string; password: string; displayName?: string }) =>
  apiRequest<{ account: MailAccount }>('/api/v1/accounts', {
    method: 'POST',
    body: JSON.stringify(input),
  })

export const apiSyncAccount = (accountId: string) =>
  apiRequest<{ started: boolean; syncing: boolean }>(
    `/api/v1/accounts/${encodeURIComponent(accountId)}/sync`,
    { method: 'POST' },
  )

export const apiFolders = (accountId: string) =>
  apiRequest<{ folders: MailFolder[] }>(
    `/api/v1/accounts/${encodeURIComponent(accountId)}/folders`,
  )

export const apiMessages = (folderId: string, limit = 50, cursor?: string | null) =>
  apiRequest<{ items: MessageSummary[]; total: number; nextCursor?: string | null }>(
    `/api/v1/folders/${encodeURIComponent(folderId)}/messages?limit=${limit}${
      cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''
    }`,
  )

export const apiMessage = (messageId: string) =>
  apiRequest<{ message: MessageDetail }>(
    `/api/v1/messages/${encodeURIComponent(messageId)}`,
  )

export const apiThread = (messageId: string) =>
  apiRequest<{ items: MessageSummary[] }>(
    `/api/v1/messages/${encodeURIComponent(messageId)}/thread`,
  )

export type SendMessageResult =
  | { sent: true; savedToSent: boolean }
  | {
      sent: false
      scheduled: true
      scheduledId: string
      scheduledFor: string
      undoSeconds?: number
    }

export const apiSendMessage = (input: SendMessageInput) =>
  apiRequest<SendMessageResult>('/api/v1/messages/send', {
    method: 'POST',
    body: JSON.stringify(input),
  })

// ── M10: folders, filters, scheduled sends, passkeys/2FA, archive import ────
export const apiCreateFolder = (accountId: string, name: string) =>
  apiRequest<{ created: true; folderId: string | null }>('/api/v1/folders', {
    method: 'POST',
    body: JSON.stringify({ accountId, name }),
  })

export const apiFilters = () => apiRequest<{ filters: MailFilter[] }>('/api/v1/filters')

export const apiCreateFilter = (input: CreateFilterInput) =>
  apiRequest<{ filter: MailFilter }>('/api/v1/filters', {
    method: 'POST',
    body: JSON.stringify(input),
  })

export const apiUpdateFilter = (id: string, input: UpdateFilterInput) =>
  apiRequest<{ filter: MailFilter }>(`/api/v1/filters/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })

export const apiDeleteFilter = (id: string) =>
  apiRequest<{ deleted: true }>(`/api/v1/filters/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })

export const apiScheduledSends = () =>
  apiRequest<{ sends: ScheduledSend[] }>('/api/v1/scheduled-sends')

export const apiCancelScheduledSend = (id: string) =>
  apiRequest<{ cancelled: true }>(`/api/v1/scheduled-sends/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })

export const apiRetryScheduledSend = (id: string) =>
  apiRequest<{ scheduled: true; scheduledFor: string }>(
    `/api/v1/scheduled-sends/${encodeURIComponent(id)}/retry`,
    { method: 'POST' },
  )

export const apiMfaStatus = () => apiRequest<MfaStatusData>('/api/v1/auth/mfa')

export const apiTotpSetup = () =>
  apiRequest<{ secret: string; otpauthUri: string }>('/api/v1/auth/2fa/setup', {
    method: 'POST',
    body: '{}',
  })

export const apiTotpEnable = (code: string) =>
  apiRequest<{ enabled: true; recoveryCodes: string[] }>('/api/v1/auth/2fa/enable', {
    method: 'POST',
    body: JSON.stringify({ code }),
  })

export const apiTotpDisable = (code: string) =>
  apiRequest<{ disabled: true }>('/api/v1/auth/2fa/disable', {
    method: 'POST',
    body: JSON.stringify({ code }),
  })

export const apiPasskeyRegisterOptions = () =>
  apiRequest<{ challengeId: string; options: Record<string, unknown> }>(
    '/api/v1/auth/passkeys/register/options',
    { method: 'POST', body: '{}' },
  )

export const apiPasskeyRegisterVerify = (
  challengeId: string,
  credential: Record<string, unknown>,
  name?: string,
) =>
  apiRequest<{ passkey: PasskeyInfo }>('/api/v1/auth/passkeys/register/verify', {
    method: 'POST',
    body: JSON.stringify({ challengeId, credential, name }),
  })

export const apiDeletePasskey = (id: string) =>
  apiRequest<{ deleted: true }>(`/api/v1/auth/passkeys/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })

export const apiPasskeyLoginOptions = (email: string) =>
  apiRequest<{ challengeId: string; options: Record<string, unknown> }>(
    '/api/v1/auth/passkeys/login/options',
    { method: 'POST', body: JSON.stringify({ email }) },
  )

export const apiPasskeyLoginVerify = (
  email: string,
  challengeId: string,
  credential: Record<string, unknown>,
) =>
  apiRequest<unknown>('/api/v1/auth/passkeys/login/verify', {
    method: 'POST',
    body: JSON.stringify({ email, challengeId, credential }),
  })

export const apiImportMail = (uploadId: string, accountId: string, folderId?: string) =>
  apiRequest<ImportMailData>('/api/v1/import/mail', {
    method: 'POST',
    body: JSON.stringify({ uploadId, accountId, folderId }),
  })

export const apiSaveDraft = (input: SaveDraftInput) =>
  apiRequest<{ saved: true; messageId: string; replaced: boolean }>('/api/v1/drafts', {
    method: 'POST',
    body: JSON.stringify(input),
  })

export const apiDeleteDraft = (accountId: string, messageId: string) =>
  apiRequest<{ deleted: true; removed: number }>(
    `/api/v1/drafts?accountId=${encodeURIComponent(accountId)}&messageId=${encodeURIComponent(messageId)}`,
    { method: 'DELETE' },
  )

export const apiSearch = (query: string, limit = 50, cursor?: string | null) =>
  apiRequest<{ items: MessageSummary[]; total: number; nextCursor?: string | null }>(
    `/api/v1/search?q=${encodeURIComponent(query)}&limit=${limit}${
      cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''
    }`,
  )

export type UploadAttachmentDto = {
  id: string
  filename: string
  contentType: string
  sizeBytes: number
  createdAt: string
}

/** Upload an outgoing attachment as raw application/octet-stream (M7). */
export async function apiUploadAttachment(file: File): Promise<UploadAttachmentDto> {
  const query = `filename=${encodeURIComponent(file.name || 'attachment')}&type=${encodeURIComponent(
    file.type || 'application/octet-stream',
  )}`
  const response = await fetch(`/api/v1/uploads?${query}`, {
    method: 'POST',
    credentials: 'include',
    headers: { Accept: 'application/json', 'Content-Type': 'application/octet-stream' },
    body: file,
  })
  let envelope: ApiEnvelope<{ upload: UploadAttachmentDto }> | null = null
  try {
    envelope = (await response.json()) as ApiEnvelope<{ upload: UploadAttachmentDto }>
  } catch {
    envelope = null
  }
  if (!response.ok || !envelope || !envelope.ok) {
    const error = envelope && !envelope.ok ? envelope.error : undefined
    throw new ApiError(
      error?.message ?? `Upload failed (${response.status})`,
      error?.code ?? 'http_error',
      response.status,
    )
  }
  return envelope.data.upload
}

export const apiMarkRead = (messageId: string, read = true) =>
  apiRequest<{ message: MessageDetail }>(
    `/api/v1/messages/${encodeURIComponent(messageId)}/read`,
    { method: 'POST', body: JSON.stringify({ read }) },
  )

export const apiUpdateFlags = (
  messageId: string,
  input: { seen?: boolean; starred?: boolean; flagged?: boolean },
) =>
  apiRequest<{ message: MessageDetail }>(
    `/api/v1/messages/${encodeURIComponent(messageId)}/flags`,
    { method: 'PATCH', body: JSON.stringify(input) },
  )

export const apiMoveMessage = (messageId: string, folderId: string) =>
  apiRequest<{ moved: true; folderId: string }>(
    `/api/v1/messages/${encodeURIComponent(messageId)}/move`,
    { method: 'POST', body: JSON.stringify({ folderId }) },
  )

export const apiArchiveMessage = (messageId: string) =>
  apiRequest<{ moved: true; folderId: string }>(
    `/api/v1/messages/${encodeURIComponent(messageId)}/archive`,
    { method: 'POST', body: '{}' },
  )

export const apiDeleteMessage = (messageId: string) =>
  apiRequest<{ deleted: true; trashed: boolean }>(
    `/api/v1/messages/${encodeURIComponent(messageId)}`,
    { method: 'DELETE' },
  )

export type BulkAction = 'archive' | 'trash' | 'read' | 'unread' | 'star' | 'unstar'

export const apiBulkMessages = (ids: string[], action: BulkAction) =>
  apiRequest<{ updated: number; failed: number }>('/api/v1/messages/bulk', {
    method: 'POST',
    body: JSON.stringify({ ids, action }),
  })

export type PushSettings = {
  enabled: boolean
  quietStart: string
  quietEnd: string
  endpointCount: number
  timezone: string
}

export const apiPushSettings = () =>
  apiRequest<{ settings: PushSettings }>('/api/v1/push/settings')

export const apiUpdatePushSettings = (input: {
  enabled?: boolean
  quietStart?: string
  quietEnd?: string
}) =>
  apiRequest<{ settings: PushSettings }>('/api/v1/push/settings', {
    method: 'PUT',
    body: JSON.stringify(input),
  })

export const apiTestPush = () =>
  apiRequest<{ sent: number; failed: number }>('/api/v1/push/test', {
    method: 'POST',
    body: '{}',
  })

export type MailXSettings = {
  signature: string
  theme: 'system' | 'dark' | 'light'
}

export const apiSettings = () =>
  apiRequest<{ settings: MailXSettings }>('/api/v1/settings')

export const apiUpdateSettings = (input: { signature?: string; theme?: MailXSettings['theme'] }) =>
  apiRequest<{ settings: MailXSettings }>('/api/v1/settings', {
    method: 'PUT',
    body: JSON.stringify(input),
  })

export type ContactSuggestion = { name: string; email: string; count: number }

export const apiContacts = (query: string, limit = 8) =>
  apiRequest<{ contacts: ContactSuggestion[] }>(
    `/api/v1/contacts?q=${encodeURIComponent(query)}&limit=${limit}`,
  )

export const apiAddContact = (email: string, name?: string) =>
  apiRequest<{ contact: ContactSuggestion; created: boolean }>('/api/v1/contacts/add', {
    method: 'POST',
    body: JSON.stringify({ email, ...(name ? { name } : {}) }),
  })

export const apiRecordContactUse = (email: string) =>
  apiRequest<{ updated: number }>('/api/v1/contacts/used', {
    method: 'POST',
    body: JSON.stringify({ email }),
  })

export type ApiTokenDto = {
  id: string
  name: string
  prefix: string
  scope: 'full' | 'read_only'
  createdAt: string
  lastUsedAt: string | null
  expiresAt: string | null
  revokedAt: string | null
}

export const apiTokens = () => apiRequest<{ tokens: ApiTokenDto[] }>('/api/v1/tokens')

export const apiCreateToken = (input: {
  name: string
  scope?: 'full' | 'read_only'
  expiresInDays?: number
}) =>
  apiRequest<{ token: ApiTokenDto; plainToken: string }>('/api/v1/tokens', {
    method: 'POST',
    body: JSON.stringify(input),
  })

export const apiRevokeToken = (id: string) =>
  apiRequest<{ revoked: true }>(`/api/v1/tokens/${encodeURIComponent(id)}`, { method: 'DELETE' })

export type SessionDto = {
  id: string
  kind: 'browser' | 'device'
  deviceName: string | null
  createdAt: string
  lastUsedAt: string
  expiresAt: string
  current: boolean
}

export const apiSessions = () =>
  apiRequest<{ sessions: SessionDto[] }>('/api/v1/auth/sessions')

export const apiRevokeSession = (id: string) =>
  apiRequest<{ revoked: true }>(`/api/v1/auth/sessions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })

export type TemplateDto = {
  id: string
  name: string
  subject: string
  body: string
  createdAt: string
  updatedAt: string
}

export const apiTemplates = () => apiRequest<{ templates: TemplateDto[] }>('/api/v1/templates')

export const apiCreateTemplate = (input: { name: string; subject?: string; body?: string }) =>
  apiRequest<{ template: TemplateDto }>('/api/v1/templates', {
    method: 'POST',
    body: JSON.stringify(input),
  })

export const apiUpdateTemplate = (
  id: string,
  input: { name?: string; subject?: string; body?: string },
) =>
  apiRequest<{ template: TemplateDto }>(`/api/v1/templates/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })

export const apiDeleteTemplate = (id: string) =>
  apiRequest<{ deleted: true }>(`/api/v1/templates/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  })

export type SnoozeInput = { minutes?: number; until?: string }

export const apiSnoozeMessage = (messageId: string, input: SnoozeInput) =>
  apiRequest<{ snoozed: true; snoozeUntil: string }>(
    `/api/v1/messages/${encodeURIComponent(messageId)}/snooze`,
    { method: 'POST', body: JSON.stringify(input) },
  )

export const apiUnsnoozeMessage = (messageId: string) =>
  apiRequest<{ returned: true; folderId: string | null }>(
    `/api/v1/messages/${encodeURIComponent(messageId)}/unsnooze`,
    { method: 'POST', body: '{}' },
  )

export const apiExportData = () => apiRequest<unknown>('/api/v1/export')

export const apiImportData = (input: unknown) =>
  apiRequest<{ settingsUpdated: boolean; templatesImported: number }>('/api/v1/import', {
    method: 'POST',
    body: JSON.stringify(input),
  })

export const attachmentUrl = (attachmentId: string) =>
  `/api/v1/attachments/${encodeURIComponent(attachmentId)}`
