import { startAuthentication } from '@simplewebauthn/browser'
import { useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import {
  ApiError,
  apiLogin,
  apiPasskeyLoginOptions,
  apiPasskeyLoginVerify,
  apiSignup,
} from '~/lib/api'
import { ThemeToggle } from './ThemeToggle'

type Mode = 'login' | 'signup'

export function AuthScreen() {
  const queryClient = useQueryClient()
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [mfaCode, setMfaCode] = useState('')
  const [mfaNeeded, setMfaNeeded] = useState(false)
  const [passkeyBusy, setPasskeyBusy] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const cleanEmail = email.trim()
    if (!cleanEmail) {
      setError('Enter your email address.')
      return
    }
    if (mode === 'signup' && password.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      if (mode === 'signup') {
        await apiSignup({
          email: cleanEmail,
          password,
          displayName: displayName.trim() || undefined,
        })
      } else {
        const code = mfaCode.trim()
        await apiLogin({
          email: cleanEmail,
          password,
          ...(code ? (/^\d{6}$/.test(code) ? { totp: code } : { recoveryCode: code }) : {}),
        })
      }
      await queryClient.invalidateQueries({ queryKey: ['me'] })
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.code === 'two_factor_required' || err.code === 'invalid_two_factor')
      ) {
        setMfaNeeded(true)
      }
      setError(err instanceof ApiError ? err.message : 'Could not reach the MailX server.')
    } finally {
      setBusy(false)
    }
  }

  async function signInWithPasskey() {
    const cleanEmail = email.trim()
    if (!cleanEmail) {
      setError('Enter your email address first, then use your passkey.')
      return
    }
    setPasskeyBusy(true)
    setError(null)
    try {
      const { challengeId, options } = await apiPasskeyLoginOptions(cleanEmail)
      const credential = await startAuthentication({
        optionsJSON: options as unknown as Parameters<typeof startAuthentication>[0]['optionsJSON'],
      })
      await apiPasskeyLoginVerify(
        cleanEmail,
        challengeId,
        credential as unknown as Record<string, unknown>,
      )
      await queryClient.invalidateQueries({ queryKey: ['me'] })
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Passkey sign-in was cancelled or is not supported in this browser.',
      )
    } finally {
      setPasskeyBusy(false)
    }
  }

  function switchMode(next: Mode) {
    setMode(next)
    setError(null)
    setMfaNeeded(false)
    setMfaCode('')
  }

  return (
    <main className="mx-auth">
      <ThemeToggle className="mx-auth-theme" />
      <div className="mx-auth-card">
        <div className="mx-auth-brand">
          <img src="/favicon.svg" alt="" width={44} height={44} />
          <div>
            <h1 className="mx-auth-title">{mode === 'login' ? 'Welcome to MailX' : 'Create your mail'}</h1>
            <p className="mx-auth-sub">
              {mode === 'login'
                ? 'Sign in to your self-hosted mailbox.'
                : 'Your own Zoho Mail client, on your own server.'}
            </p>
          </div>
        </div>

        <form className="mx-form" onSubmit={submit} noValidate>
          {mode === 'signup' ? (
            <label className="mx-field">
              <span>Display name</span>
              <input
                className="mx-input"
                name="displayName"
                autoComplete="name"
                placeholder="Optional"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                disabled={busy}
              />
            </label>
          ) : null}

          <label className="mx-field">
            <span>Email</span>
            <input
              className="mx-input"
              name="email"
              type="email"
              autoComplete="username"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={busy}
              required
            />
          </label>

          <label className="mx-field">
            <span>Password</span>
            <div className="mx-password">
              <input
                className="mx-input"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={busy}
                required
              />
              <button
                type="button"
                className="mx-eye"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((v) => !v)}
                disabled={busy}
              >
                {showPassword ? (
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                    <path
                      d="M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.9 5.2A10.4 10.4 0 0 1 12 5c5 0 8.6 3.4 10 7-0.5 1.3-1.4 2.8-2.7 4M6.3 6.8C4.4 8 3 9.8 2 12c1.4 3.6 5 7 10 7 1.5 0 2.9-0.3 4.2-0.9"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                    <path
                      d="M2 12c1.4-3.6 5-7 10-7s8.6 3.4 10 7c-1.4 3.6-5 7-10 7S3.4 15.6 2 12z"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                    />
                    <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
                  </svg>
                )}
              </button>
            </div>
          </label>

          {mode === 'login' && mfaNeeded ? (
            <label className="mx-field">
              <span>Two-factor code</span>
              <input
                className="mx-input"
                name="mfaCode"
                autoComplete="one-time-code"
                placeholder="6-digit code or recovery code"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                disabled={busy}
                required
              />
            </label>
          ) : null}

          {error ? (
            <p className="mx-error" role="alert">
              {error}
            </p>
          ) : null}

          <button className="mx-btn mx-btn-primary" type="submit" disabled={busy || passkeyBusy}>
            {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>

          {mode === 'login' ? (
            <button
              className="mx-btn mx-btn-ghost"
              type="button"
              onClick={() => void signInWithPasskey()}
              disabled={busy || passkeyBusy}
            >
              {passkeyBusy ? 'Waiting for passkey…' : 'Sign in with a passkey'}
            </button>
          ) : null}
        </form>

        <p className="mx-auth-switch">
          {mode === 'login' ? "Don't have an account? " : 'Already have an account? '}
          <button type="button" className="mx-link" onClick={() => switchMode(mode === 'login' ? 'signup' : 'login')}>
            {mode === 'login' ? 'Create one' : 'Sign in'}
          </button>
        </p>
      </div>
    </main>
  )
}
