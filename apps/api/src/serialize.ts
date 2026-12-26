import type { AuthData, MeData } from '@mailx/contract'
import { publicUserSchema, sessionInfoSchema } from '@mailx/contract'
import type { Session, User } from '@mailx/db'
import type { z } from 'zod'

type PublicUser = z.infer<typeof publicUserSchema>
type SessionInfo = z.infer<typeof sessionInfoSchema>

export function iso(ms: number): string {
  return new Date(ms).toISOString()
}

export function serializeUser(user: User): PublicUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    createdAt: iso(user.createdAt),
  }
}

export function serializeSession(session: Session): SessionInfo {
  return {
    id: session.id,
    kind: session.kind,
    deviceName: session.deviceName,
    createdAt: iso(session.createdAt),
    lastUsedAt: iso(session.lastUsedAt),
    expiresAt: iso(session.expiresAt),
  }
}

export function authData(user: User, session: Session, token?: string): AuthData {
  return {
    user: serializeUser(user),
    session: serializeSession(session),
    ...(token ? { token } : {}),
  }
}

export function meData(user: User, session: Session): MeData {
  return { user: serializeUser(user), session: serializeSession(session) }
}
