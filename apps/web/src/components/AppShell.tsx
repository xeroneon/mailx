import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type FormEvent } from 'react'
import type { MailAccount, MailFolder, MeData, MessageDetail } from '@mailx/contract'
import {
  ApiError,
  apiAccounts,
  apiConnectAccount,
  apiFolders,
  apiLogout,
  apiMarkRead,
  apiMessage,
  apiMessages,
  apiSyncAccount,
  attachmentUrl,
} from '~/lib/api'
import { formatBytes, formatRelative, formatShortDate, initialsFromName } from '~/lib/format'

const ROLE_GLYPHS: Record<string, string> = {
  inbox: 'M3 6h18v12H3z M3 7l9 6 9-6',
  notification: 'M12 4a5 5 0 0 1 5 5v4l2 3H5l2-3V9a5 5 0 0 1 5-5z',
  newsletter: 'M4 5h16v14H4z M8 9h8 M8 13h5',
  sent: 'M4 12l16-8-6 16-3-6-7-2z',
  drafts: 'M5 5h14v14H5z M9 12h6',
  snooze: 'M12 7v5l3 2 M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z',
  archive: 'M4 6h16v4H4z M6 10h12v8H6z M10 13h4',
  spam: 'M12 4l8 14H4z M12 10v4 M12 16v.5',
  templates: 'M5 4h14v16H5z M9 8h6 M9 12h6 M9 16h3',
  trash: 'M5 7h14 M10 7V5h4v2 M7 7l1 13h8l1-13',
  other: 'M4 5h16v14H4z',
}

function glyphFor(role: string): string {
  return ROLE_GLYPHS[role] ?? ROLE_GLYPHS.other ?? ''
}

function senderLabel(from: MessageDetail['from'] | MessageDetail['to']): string {
  const first = from[0]
  if (!first) return 'Unknown sender'
  return first.name || first.email
}

function addressList(list: MessageDetail['to']): string {
  return list.map((a) => (a.name ? `${a.name} <${a.email}>` : a.email)).join(', ')
}

export function AppShell({ user }: { user: MeData['user'] }) {
  const queryClient = useQueryClient()
  const [signingOut, setSigningOut] = useState(false)
  const accountsQuery = useQuery({
    queryKey: ['accounts'],
    queryFn: apiAccounts,
    refetchInterval: 30_000,
  })

  async function signOut() {
    if (signingOut) return
    setSigningOut(true)
    try {
      await apiLogout()
    } catch {
      // Even if the call failed, drop the local session view.
    }
    await queryClient.invalidateQueries({ queryKey: ['me'] })
    queryClient.removeQueries({ queryKey: ['accounts'] })
    queryClient.removeQueries({ queryKey: ['folders'] })
    queryClient.removeQueries({ queryKey: ['messages'] })
    queryClient.removeQueries({ queryKey: ['message'] })
    setSigningOut(false)
  }

  if (accountsQuery.isPending) {
    return (
      <main className="mx-splash">
        <img src="/favicon.svg" alt="" width={44} height={44} />
        <p>Loading your mailbox…</p>
      </main>
    )
  }

  if (accountsQuery.isError) {
    return (
      <main className="mx-splash">
        <div className="mx-empty-card">
          <h2>Could not reach your mail server</h2>
          <p>{accountsQuery.error instanceof Error ? accountsQuery.error.message : 'Try again.'}</p>
          <button className="mx-btn mx-btn-ghost mx-retry" type="button" onClick={() => accountsQuery.refetch()}>
            Retry
          </button>
        </div>
      </main>
    )
  }

  const account = accountsQuery.data.accounts[0]
  if (!account) {
    return (
      <ConnectZoho
        onConnected={async () => {
          await accountsQuery.refetch()
        }}
        onSignOut={signOut}
        signingOut={signingOut}
      />
    )
  }

  return (
    <MailWorkspace
      user={user}
      account={account}
      signingOut={signingOut}
      onSignOut={signOut}
    />
  )
}

// ── Connect Zoho (no account yet) ───────────────────────────────────────────
function ConnectZoho({
  onConnected,
  onSignOut,
  signingOut,
}: {
  onConnected: () => Promise<void>
  onSignOut: () => void
  signingOut: boolean
}) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    const cleanEmail = email.trim()
    if (!cleanEmail) {
      setError('Enter your Zoho Mail address.')
      return
    }
    if (!password) {
      setError('Enter your Zoho app-specific password.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await apiConnectAccount({ email: cleanEmail, password })
      await onConnected()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reach the MailX server.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auth">
      <div className="mx-auth-card">
        <div className="mx-auth-brand">
          <img src="/favicon.svg" alt="" width={44} height={44} />
          <div>
            <h1 className="mx-auth-title">Connect Zoho Mail</h1>
            <p className="mx-auth-sub">One-time setup — syncs your whole mailbox.</p>
          </div>
        </div>

        <form className="mx-form" onSubmit={submit} noValidate>
          <label className="mx-field">
            <span>Zoho email</span>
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
            <span>Zoho app-specific password</span>
            <div className="mx-password">
              <input
                className="mx-input"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="off"
                placeholder="From Zoho Account → Security → App Passwords"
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
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path
                    d="M2 12c1.4-3.6 5-7 10-7s8.6 3.4 10 7c-1.4 3.6-5 7-10 7S3.4 15.6 2 12z"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                  />
                  <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
                  {showPassword ? null : (
                    <path d="M4 4l16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                  )}
                </svg>
              </button>
            </div>
          </label>

          {error ? (
            <p className="mx-error" role="alert">
              {error}
            </p>
          ) : null}

          <button className="mx-btn mx-btn-primary" type="submit" disabled={busy}>
            {busy ? 'Connecting to Zoho…' : 'Connect Zoho Mail'}
          </button>
        </form>

        <p className="mx-auth-hint">
          Create an app password in Zoho Account → Security → App Passwords (one password for
          MailX, not your Zoho login). It is sent once to your MailX server and stored there —
          the browser never keeps it. Mail is read over IMAP with <code>BODY.PEEK</code>, so
          syncing never marks messages read.
        </p>

        <p className="mx-auth-switch">
          <button type="button" className="mx-link" onClick={onSignOut} disabled={signingOut}>
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </p>
      </div>
    </main>
  )
}

// ── Mail workspace ──────────────────────────────────────────────────────────
function MailWorkspace({
  user,
  account,
  signingOut,
  onSignOut,
}: {
  user: MeData['user']
  account: MailAccount
  signingOut: boolean
  onSignOut: () => void
}) {
  const queryClient = useQueryClient()
  const [folderId, setFolderId] = useState<string | null>(null)
  const [messageId, setMessageId] = useState<string | null>(null)
  const [syncing, setSyncing] = useState(false)

  const foldersQuery = useQuery({
    queryKey: ['folders', account.id],
    queryFn: () => apiFolders(account.id),
    refetchInterval: 30_000,
  })
  const folders = foldersQuery.data?.folders ?? []

  useEffect(() => {
    if (folders.length === 0) return
    if (folderId && folders.some((f) => f.id === folderId)) return
    const inbox = folders.find((f) => f.role === 'inbox') ?? folders[0]
    if (inbox) setFolderId(inbox.id)
  }, [folders, folderId])

  const activeFolder = folders.find((f) => f.id === folderId) ?? null

  const messagesQuery = useQuery({
    queryKey: ['messages', folderId],
    queryFn: () => apiMessages(folderId as string, 50),
    enabled: !!folderId,
    refetchInterval: 30_000,
  })

  const messageQuery = useQuery({
    queryKey: ['message', messageId],
    queryFn: () => apiMessage(messageId as string),
    enabled: !!messageId,
  })
  const detail = messageQuery.data?.message ?? null

  // Opening a message is the explicit user action that marks it read on Zoho.
  useEffect(() => {
    if (!detail || detail.seen) return
    let cancelled = false
    apiMarkRead(detail.id, true)
      .then(({ message }) => {
        if (cancelled) return
        queryClient.setQueryData(['message', message.id], { message })
        void queryClient.invalidateQueries({ queryKey: ['messages'] })
        void queryClient.invalidateQueries({ queryKey: ['folders', account.id] })
      })
      .catch(() => {
        // Local state stays; next open retries.
      })
    return () => {
      cancelled = true
    }
  }, [detail, queryClient, account.id])

  async function refreshNow() {
    if (syncing) return
    setSyncing(true)
    try {
      await apiSyncAccount(account.id)
    } catch {
      // Button stays useful; error surfaces through sync state below.
    }
    window.setTimeout(async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['accounts'] }),
        queryClient.invalidateQueries({ queryKey: ['folders', account.id] }),
        folderId ? queryClient.invalidateQueries({ queryKey: ['messages', folderId] }) : null,
      ])
      setSyncing(false)
    }, 1600)
  }

  function selectFolder(id: string) {
    setFolderId(id)
    setMessageId(null)
  }

  const items = messagesQuery.data?.items ?? []
  const total = messagesQuery.data?.total ?? activeFolder?.totalCount ?? 0
  const errorMessage =
    (foldersQuery.error instanceof Error && foldersQuery.error.message) ||
    (messagesQuery.error instanceof Error && messagesQuery.error.message) ||
    (messageQuery.error instanceof Error && messageQuery.error.message) ||
    account.lastSyncError ||
    null

  return (
    <div className={`mx-mail${messageId ? ' reading' : ''}`}>
      <aside className="mx-sidebar" aria-label="Mailbox">
        <div className="mx-brand">
          <img src="/favicon.svg" alt="" width={28} height={28} />
          <span>MailX</span>
        </div>

        <div className="mx-account">
          <span className="mx-avatar" aria-hidden="true">
            {initialsFromName(account.displayName || account.email)}
          </span>
          <div className="mx-account-meta">
            <strong>{account.displayName || account.email}</strong>
            <span>{account.email}</span>
          </div>
        </div>

        <nav className="mx-folders" aria-label="Folders">
          <p className="mx-folders-label">Zoho Mail</p>
          {foldersQuery.isPending ? (
            <p className="mx-side-note">Loading folders…</p>
          ) : folders.length === 0 ? (
            <p className="mx-side-note">Syncing folders from Zoho…</p>
          ) : (
            folders.map((folder) => (
              <button
                key={folder.id}
                type="button"
                className={`mx-folder${folder.id === folderId ? ' is-active' : ''}`}
                onClick={() => selectFolder(folder.id)}
                aria-current={folder.id === folderId ? 'true' : undefined}
              >
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path
                    d={glyphFor(folder.role)}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span>{folder.name}</span>
                {folder.unreadCount > 0 ? (
                  <em className="mx-unread">{folder.unreadCount}</em>
                ) : (
                  <em>{folder.totalCount}</em>
                )}
              </button>
            ))
          )}
        </nav>

        <div className="mx-syncrow">
          <span className="mx-sync-status" title={account.lastSyncError ?? undefined}>
            Synced {formatRelative(account.lastSyncAt)}
          </span>
          <button
            type="button"
            className="mx-sync-btn"
            onClick={refreshNow}
            disabled={syncing}
            aria-label="Sync now"
          >
            {syncing ? 'Syncing…' : 'Sync now'}
          </button>
        </div>

        <div className="mx-sidebar-footer">
          <div className="mx-signed-in">
            <span>{user.displayName}</span>
            <small>{user.email}</small>
          </div>
          <button className="mx-btn mx-btn-ghost" type="button" onClick={onSignOut} disabled={signingOut}>
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </aside>

      <section className="mx-listpane" aria-label="Messages">
        <header className="mx-listhead">
          <div className="mx-mobilebar">
            <span className="mx-brand-mini">
              <img src="/favicon.svg" alt="" width={24} height={24} /> MailX
            </span>
            <button className="mx-btn mx-btn-ghost mx-btn-tiny" type="button" onClick={onSignOut}>
              Sign out
            </button>
          </div>
          <div className="mx-listhead-row">
            <h1>{activeFolder?.name ?? 'Mail'}</h1>
            <span className="mx-count">{total} messages</span>
          </div>
          <label className="mx-folder-select">
            <span className="mx-visually-hidden">Folder</span>
            <select
              value={folderId ?? ''}
              onChange={(e) => selectFolder(e.target.value)}
              aria-label="Choose folder"
            >
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} ({f.unreadCount > 0 ? `${f.unreadCount} unread / ` : ''}
                  {f.totalCount})
                </option>
              ))}
            </select>
          </label>
        </header>

        {errorMessage ? (
          <p className="mx-error mx-inline-error" role="alert">
            {errorMessage}
          </p>
        ) : null}

        <div className="mx-msglist">
          {!folderId || foldersQuery.isPending ? (
            <p className="mx-list-note">Loading…</p>
          ) : messagesQuery.isPending ? (
            <p className="mx-list-note">Loading messages…</p>
          ) : items.length === 0 ? (
            <div className="mx-list-empty">
              <strong>No messages yet</strong>
              <p>
                {account.lastSyncAt
                  ? 'This folder is empty, or the first sync is still running — hit Sync now.'
                  : 'The first Zoho sync is running; messages will appear here shortly.'}
              </p>
            </div>
          ) : (
            items.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`mx-msg${m.seen ? '' : ' is-unread'}${m.id === messageId ? ' is-selected' : ''}`}
                onClick={() => setMessageId(m.id)}
              >
                <span className="mx-msg-top">
                  <span className="mx-msg-from">
                    {m.seen ? null : <i className="mx-dot" aria-label="Unread" />}
                    {senderLabel(m.from)}
                  </span>
                  <span className="mx-msg-date">{formatShortDate(Date.parse(m.date))}</span>
                </span>
                <span className="mx-msg-subject">
                  {m.subject}
                  {m.hasAttachments ? <span className="mx-clip">📎</span> : null}
                </span>
                {m.snippet ? <span className="mx-msg-snippet">{m.snippet}</span> : null}
              </button>
            ))
          )}
        </div>
      </section>

      <section className="mx-reader" aria-label="Reader">
        {!messageId ? (
          <div className="mx-reader-empty">
            <img src="/favicon.svg" alt="" width={44} height={44} />
            <strong>Select a message</strong>
            <p>Your mail from Zoho is indexed on your own MailX server.</p>
          </div>
        ) : messageQuery.isPending ? (
          <div className="mx-reader-empty">
            <p>Fetching message from Zoho…</p>
          </div>
        ) : messageQuery.isError || !detail ? (
          <div className="mx-reader-empty">
            <strong>Could not open this message</strong>
            <p>{errorMessage ?? 'Try again in a moment.'}</p>
          </div>
        ) : (
          <article className="mx-reader-doc">
            <div className="mx-reader-head">
              <button className="mx-back" type="button" onClick={() => setMessageId(null)}>
                ← Back
              </button>
              <h2>{detail.subject}</h2>
              <div className="mx-reader-meta">
                <div>
                  <strong>{senderLabel(detail.from)}</strong>{' '}
                  <span className="mx-meta-mail">{detail.from[0]?.email}</span>
                </div>
                <div className="mx-meta-line">To: {addressList(detail.to)}</div>
                <div className="mx-meta-line">
                  {new Date(detail.date).toLocaleString(undefined, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                  {detail.starred ? ' · ★' : ''}
                </div>
              </div>
            </div>

            {detail.attachments.length > 0 ? (
              <div className="mx-attachments">
                {detail.attachments.map((att) => (
                  <a
                    key={att.id}
                    className="mx-attach"
                    href={attachmentUrl(att.id)}
                    download={att.filename}
                  >
                    📎 {att.filename} <span>{formatBytes(att.sizeBytes)}</span>
                  </a>
                ))}
              </div>
            ) : null}

            {detail.bodyHtml ? (
              <div
                className="mx-body"
                // Server-sanitized in apps/api/src/mail/html.ts (no scripts/img/js: links).
                dangerouslySetInnerHTML={{ __html: detail.bodyHtml }}
              />
            ) : (
              <pre className="mx-body mx-body-text">{detail.bodyText ?? '(No content)'}</pre>
            )}
          </article>
        )}
      </section>
    </div>
  )
}
