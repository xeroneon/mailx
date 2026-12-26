import type { MeData } from '@mailx/contract'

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

export const apiLogin = (input: { email: string; password: string }) =>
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
