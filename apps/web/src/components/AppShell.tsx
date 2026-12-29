import { startRegistration } from '@simplewebauthn/browser'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { MailAccount, MeData, MessageDetail, MessageSummary } from '@mailx/contract'
import {
  ApiError,
  apiAccounts,
  apiArchiveMessage,
  apiBulkMessages,
  apiCancelScheduledSend,
  apiAddContact,
  apiConnectAccount,
  apiRecordContactUse,
  apiContacts,
  apiCreateFilter,
  apiCreateFolder,
  apiCreateTemplate,
  apiCreateToken,
  apiDeleteDraft,
  apiDeleteFilter,
  apiDeleteMessage,
  apiDeletePasskey,
  apiDeleteTemplate,
  apiExportData,
  apiFilters,
  apiFolders,
  apiImportData,
  apiImportMail,
  apiLogout,
  apiMarkRead,
  apiMessage,
  apiMessages,
  apiMfaStatus,
  apiMoveMessage,
  apiPasskeyRegisterOptions,
  apiPasskeyRegisterVerify,
  apiPushSettings,
  apiRetryScheduledSend,
  apiRevokeSession,
  apiRevokeToken,
  apiSaveDraft,
  apiScheduledSends,
  apiSearch,
  apiSendMessage,
  apiSessions,
  apiSettings,
  apiSnoozeMessage,
  apiSyncAccount,
  apiTemplates,
  apiTestPush,
  apiThread,
  apiTokens,
  apiTotpDisable,
  apiTotpEnable,
  apiTotpSetup,
  apiUnsnoozeMessage,
  apiUpdateFilter,
  apiUpdateFlags,
  apiUpdatePushSettings,
  apiUpdateSettings,
  apiUpdateTemplate,
  apiUploadAttachment,
  type ApiTokenDto,
  type ContactSuggestion,
  type MailXSettings,
  type SendMessageResult,
  type SessionDto,
  type TemplateDto,
  type UploadAttachmentDto,
  type BulkAction,
  attachmentUrl,
} from '~/lib/api'
import { applyThemePreference } from '~/lib/theme'
import { clearPersistedQueryCache } from '~/lib/query-persist'
import { ThemeToggle } from './ThemeToggle'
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

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function senderLabel(from: MessageDetail['from'] | MessageDetail['to']): string {
  const first = from[0]
  if (!first) return 'Unknown sender'
  return first.name || first.email
}

function addressList(list: MessageDetail['to']): string {
  return list.map((a) => (a.name ? `${a.name} <${a.email}>` : a.email)).join(', ')
}

function oneAddress(address: MessageDetail['from'][number]): string {
  return address.name ? `${address.name} <${address.email}>` : address.email
}

function replySubject(subject: string): string {
  return /^re:/i.test(subject.trim()) ? subject : `Re: ${subject}`
}

function forwardSubject(subject: string): string {
  return /^(fwd|fw):/i.test(subject.trim()) ? subject : `Fwd: ${subject}`
}

type ComposerDraft = {
  title: string
  to: string
  cc: string
  subject: string
  text: string
  inReplyTo?: string | null
  draftMessageId?: string | null
}

export function AppShell({ user }: { user: MeData['user'] }) {
  const queryClient = useQueryClient()
  const [signingOut, setSigningOut] = useState(false)
  const [activeAccountId, setActiveAccountId] = useState<string | null>(null)
  const accountsQuery = useQuery({
    queryKey: ['accounts'],
    queryFn: apiAccounts,
    refetchInterval: 30_000,
  })
  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: apiSettings,
    staleTime: 5 * 60_000,
  })
  useEffect(() => {
    if (settingsQuery.data?.settings.theme) {
      applyThemePreference(settingsQuery.data.settings.theme)
    }
  }, [settingsQuery.data?.settings.theme])

  useEffect(() => {
    const error = accountsQuery.error
    if (error instanceof ApiError && error.status === 401) {
      clearPersistedQueryCache()
      queryClient.removeQueries({ queryKey: ['accounts'] })
      queryClient.removeQueries({ queryKey: ['folders'] })
      queryClient.removeQueries({ queryKey: ['messages'] })
      queryClient.removeQueries({ queryKey: ['message'] })
      void queryClient.invalidateQueries({ queryKey: ['me'] })
    }
  }, [accountsQuery.error, queryClient])

  async function signOut() {
    if (signingOut) return
    setSigningOut(true)
    try {
      await apiLogout()
    } catch {
      // Even if the call failed, drop the local session view.
    }
    clearPersistedQueryCache()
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

  const accounts = accountsQuery.data.accounts
  const account = accounts.find((item) => item.id === activeAccountId) ?? accounts[0]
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
      key={account.id}
      user={user}
      accounts={accounts}
      account={account}
      signingOut={signingOut}
      onSignOut={signOut}
      onSelectAccount={(id) => setActiveAccountId(id)}
      onAccountConnected={async (connected) => {
        await accountsQuery.refetch()
        setActiveAccountId(connected.id)
      }}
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
  accounts,
  account,
  signingOut,
  onSignOut,
  onSelectAccount,
  onAccountConnected,
}: {
  user: MeData['user']
  accounts: MailAccount[]
  account: MailAccount
  signingOut: boolean
  onSignOut: () => void
  onSelectAccount: (accountId: string) => void
  onAccountConnected: (account: MailAccount) => Promise<void>
}) {
  const queryClient = useQueryClient()
  const [folderId, setFolderId] = useState<string | null>(null)
  const [messageId, setMessageId] = useState<string | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [composer, setComposer] = useState<ComposerDraft | null>(null)
  const [sentNotice, setSentNotice] = useState<string | null>(null)
  const [searchInput, setSearchInput] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [actionError, setActionError] = useState<string | null>(null)
  const [contactBusyEmail, setContactBusyEmail] = useState<string | null>(null)
  const [contactNotice, setContactNotice] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [selectMode, setSelectMode] = useState(false)
  const [bulkBusy, setBulkBusy] = useState(false)
  const [showNotifications, setShowNotifications] = useState(false)
  const [pushNotice, setPushNotice] = useState<string | null>(null)
  const [pushBusy, setPushBusy] = useState(false)
  const [quietStart, setQuietStart] = useState('22:00')
  const [quietEnd, setQuietEnd] = useState('07:00')
  const [showSettings, setShowSettings] = useState(false)
  const [showAddAccount, setShowAddAccount] = useState(false)
  const [settingsDraft, setSettingsDraft] = useState<{
    signature: string
    theme: MailXSettings['theme']
  }>({ signature: '', theme: 'system' })
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null)
  const [settingsBusy, setSettingsBusy] = useState(false)
  const [newTokenName, setNewTokenName] = useState('')
  const [newTokenScope, setNewTokenScope] = useState<'full' | 'read_only'>('full')
  const [newTokenExpiry, setNewTokenExpiry] = useState('')
  const [newPlainToken, setNewPlainToken] = useState<string | null>(null)
  const [templateName, setTemplateName] = useState('')
  const [templateSubject, setTemplateSubject] = useState('')
  const [templateBody, setTemplateBody] = useState('')
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null)
  const [folderExtra, setFolderExtra] = useState<MessageSummary[]>([])
  const [folderCursor, setFolderCursor] = useState<string | null | undefined>(undefined)
  const [searchExtra, setSearchExtra] = useState<MessageSummary[]>([])
  const [searchCursor, setSearchCursor] = useState<string | null | undefined>(undefined)
  const [loadingMore, setLoadingMore] = useState(false)
  const [customSnoozeAt, setCustomSnoozeAt] = useState('')
  const [undoSend, setUndoSend] = useState<{ id: string; subject: string } | null>(null)
  const undoTimerRef = useRef<number | null>(null)
  const [newFolderOpen, setNewFolderOpen] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const [folderBusy, setFolderBusy] = useState(false)
  const [filterName, setFilterName] = useState('')
  const [filterFrom, setFilterFrom] = useState('')
  const [filterSubject, setFilterSubject] = useState('')
  const [filterMoveTo, setFilterMoveTo] = useState('')
  const [filterTrash, setFilterTrash] = useState(false)
  const [filterMarkRead, setFilterMarkRead] = useState(false)
  const [filterStar, setFilterStar] = useState(false)
  const [filterBusy, setFilterBusy] = useState(false)
  const [mfaBusy, setMfaBusy] = useState(false)
  const [mfaNotice, setMfaNotice] = useState<string | null>(null)
  const [totpSetup, setTotpSetup] = useState<{ secret: string; otpauthUri: string } | null>(null)
  const [totpCode, setTotpCode] = useState('')
  const [totpRecoveryCodes, setTotpRecoveryCodes] = useState<string[] | null>(null)
  const [passkeyName, setPasskeyName] = useState('')
  const [mailImportBusy, setMailImportBusy] = useState(false)
  const [cursorIndex, setCursorIndex] = useState(-1)
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )
  const searchRef = useRef<HTMLInputElement | null>(null)
  const autoReadRef = useRef<string | null>(null)
  const lastMessageIdRef = useRef<string | null>(null)
  const prefetchTimerRef = useRef<number | null>(null)

  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: apiSettings,
  })
  const templatesQuery = useQuery({
    queryKey: ['templates'],
    queryFn: apiTemplates,
  })
  const tokensQuery = useQuery({
    queryKey: ['tokens'],
    queryFn: apiTokens,
    enabled: showSettings,
  })
  const sessionsQuery = useQuery({
    queryKey: ['sessions'],
    queryFn: apiSessions,
    enabled: showSettings,
  })
  const filtersQuery = useQuery({
    queryKey: ['filters'],
    queryFn: apiFilters,
    enabled: showSettings,
  })
  const scheduledSendsQuery = useQuery({
    queryKey: ['scheduled-sends'],
    queryFn: apiScheduledSends,
    enabled: showSettings,
  })
  const mfaQuery = useQuery({
    queryKey: ['mfa'],
    queryFn: apiMfaStatus,
    enabled: showSettings,
  })
  const templates = templatesQuery.data?.templates ?? []
  const apiTokensList = tokensQuery.data?.tokens ?? []
  const sessionsList = sessionsQuery.data?.sessions ?? []
  const filtersList = filtersQuery.data?.filters ?? []
  const scheduledSendsList = scheduledSendsQuery.data?.sends ?? []
  const mfaStatus = mfaQuery.data ?? {
    totpEnabled: false,
    recoveryCodesRemaining: 0,
    passkeys: [],
  }
  const userSettings = settingsQuery.data?.settings ?? { signature: '', theme: 'system' as const }
  useEffect(() => {
    if (settingsQuery.data?.settings) {
      applyThemePreference(settingsQuery.data.settings.theme)
    }
  }, [settingsQuery.data?.settings])
  useEffect(() => {
    const goOnline = () => setOnline(true)
    const goOffline = () => setOnline(false)
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)
    return () => {
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
    }
  }, [])
  useEffect(
    () => () => {
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current)
      if (prefetchTimerRef.current) window.clearTimeout(prefetchTimerRef.current)
    },
    [],
  )

  const foldersQuery = useQuery({
    queryKey: ['folders', account.id],
    queryFn: () => apiFolders(account.id),
    refetchInterval: 30_000,
  })
  const folders = foldersQuery.data?.folders ?? []

  useEffect(() => {
    if (typeof window === 'undefined') return
    const message = new URLSearchParams(window.location.search).get('message')
    if (!message) return
    setMessageId(message)
    window.history.replaceState(null, '', window.location.pathname)
  }, [])

  const fallbackFolderId = folders.find((f) => f.role === 'inbox')?.id ?? folders[0]?.id ?? null
  const activeFolderId =
    folderId && folders.some((f) => f.id === folderId) ? folderId : fallbackFolderId
  const activeFolder = folders.find((f) => f.id === activeFolderId) ?? null

  const messagesQuery = useQuery({
    queryKey: ['messages', activeFolderId],
    queryFn: () => apiMessages(activeFolderId as string, 50),
    enabled: !!activeFolderId,
    staleTime: 20_000,
    refetchInterval: 30_000,
  })

  const searching = searchTerm.trim().length > 0
  const searchQuery = useQuery({
    queryKey: ['search', searchTerm],
    queryFn: () => apiSearch(searchTerm, 50),
    enabled: searching,
  })

  useEffect(() => {
    setFolderExtra([])
    setFolderCursor(undefined)
  }, [activeFolderId])

  useEffect(() => {
    setSearchExtra([])
    setSearchCursor(undefined)
  }, [searchTerm])

  const messageQuery = useQuery({
    queryKey: ['message', messageId],
    queryFn: () => apiMessage(messageId as string),
    enabled: !!messageId,
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
  })
  const detail = messageQuery.data?.message ?? null

  const threadQuery = useQuery({
    queryKey: ['thread', messageId],
    queryFn: () => apiThread(messageId as string),
    enabled: !!messageId,
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
  })
  const threadItems = threadQuery.data?.items ?? []

  function prefetchMessageDetail(summary: MessageSummary) {
    void queryClient.prefetchQuery({
      queryKey: ['message', summary.id],
      queryFn: () => apiMessage(summary.id),
      staleTime: 5 * 60_000,
    })
    void queryClient.prefetchQuery({
      queryKey: ['thread', summary.id],
      queryFn: () => apiThread(summary.id),
      staleTime: 5 * 60_000,
    })
  }

  function scheduleMessagePrefetch(summary: MessageSummary) {
    if (prefetchTimerRef.current) window.clearTimeout(prefetchTimerRef.current)
    prefetchTimerRef.current = window.setTimeout(() => {
      prefetchTimerRef.current = null
      prefetchMessageDetail(summary)
    }, 90)
  }

  function cancelMessagePrefetch() {
    if (prefetchTimerRef.current) {
      window.clearTimeout(prefetchTimerRef.current)
      prefetchTimerRef.current = null
    }
  }

  // Opening a message is the explicit user action that marks it read on Zoho.
  useEffect(() => {
    if (lastMessageIdRef.current !== messageId) {
      lastMessageIdRef.current = messageId
      autoReadRef.current = null
      setActionError(null)
      setContactNotice(null)
    }
    if (!detail || detail.seen || autoReadRef.current === detail.id) return
    autoReadRef.current = detail.id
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
  }, [messageId, detail, queryClient, account.id])

  async function handleToggleStar(current: MessageDetail) {
    setActionError(null)
    try {
      const { message } = await apiUpdateFlags(current.id, { starred: !current.starred })
      queryClient.setQueryData(['message', message.id], { message })
      void queryClient.invalidateQueries({ queryKey: ['messages'] })
      void queryClient.invalidateQueries({ queryKey: ['search'] })
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update the star.')
    }
  }

  async function handleToggleRead(current: MessageDetail) {
    setActionError(null)
    const nextRead = !current.seen
    if (!nextRead) autoReadRef.current = current.id
    try {
      const { message } = await apiUpdateFlags(current.id, { seen: nextRead })
      queryClient.setQueryData(['message', message.id], { message })
      void queryClient.invalidateQueries({ queryKey: ['messages'] })
      void queryClient.invalidateQueries({ queryKey: ['folders', account.id] })
      void queryClient.invalidateQueries({ queryKey: ['search'] })
      if (!nextRead) setMessageId(null)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update read state.')
    }
  }

  async function handleAddContact(from: MessageDetail['from']) {
    const first = from[0]
    const email = first?.email?.trim()
    if (!email) return
    setContactBusyEmail(email)
    setContactNotice(null)
    try {
      const res = await apiAddContact(email, first?.name?.trim() || undefined)
      const label = res.contact.name || email
      setContactNotice(
        res.created ? `${label} added to ContactsX.` : `${label} is already in ContactsX.`,
      )
      void queryClient.invalidateQueries({ queryKey: ['contacts'] })
    } catch (err) {
      setContactNotice(err instanceof Error ? err.message : 'Could not add to ContactsX.')
    } finally {
      setContactBusyEmail(null)
    }
  }

  async function handleArchive(current: MessageDetail) {
    setActionError(null)
    try {
      await apiArchiveMessage(current.id)
      setMessageId(null)
      setSentNotice('Message archived.')
      window.setTimeout(() => setSentNotice(null), 4000)
      void queryClient.invalidateQueries({ queryKey: ['messages'] })
      void queryClient.invalidateQueries({ queryKey: ['folders', account.id] })
      void queryClient.invalidateQueries({ queryKey: ['search'] })
      window.setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: ['messages'] })
        void queryClient.invalidateQueries({ queryKey: ['folders', account.id] })
      }, 2500)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not archive the message.')
    }
  }

  async function handleDelete(current: MessageDetail) {
    setActionError(null)
    try {
      const result = await apiDeleteMessage(current.id)
      setMessageId(null)
      setSentNotice(result.trashed ? 'Message moved to Trash.' : 'Message deleted.')
      window.setTimeout(() => setSentNotice(null), 4000)
      void queryClient.invalidateQueries({ queryKey: ['messages'] })
      void queryClient.invalidateQueries({ queryKey: ['folders', account.id] })
      void queryClient.invalidateQueries({ queryKey: ['search'] })
      window.setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: ['messages'] })
        void queryClient.invalidateQueries({ queryKey: ['folders', account.id] })
      }, 2500)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not delete the message.')
    }
  }

  const pushQuery = useQuery({
    queryKey: ['push-settings'],
    queryFn: apiPushSettings,
    enabled: showNotifications,
  })
  const pushSettings = pushQuery.data?.settings
  useEffect(() => {
    if (!pushSettings) return
    setQuietStart(pushSettings.quietStart)
    setQuietEnd(pushSettings.quietEnd)
  }, [pushSettings])

  async function savePush(patch: { enabled?: boolean; quietStart?: string; quietEnd?: string }) {
    setPushBusy(true)
    setPushNotice(null)
    try {
      const result = await apiUpdatePushSettings(patch)
      queryClient.setQueryData(['push-settings'], result)
      setPushNotice('Notification settings saved.')
    } catch (err) {
      setPushNotice(err instanceof Error ? err.message : 'Could not save notification settings.')
    } finally {
      setPushBusy(false)
    }
  }

  async function sendTestPush() {
    setPushBusy(true)
    setPushNotice(null)
    try {
      const result = await apiTestPush()
      setPushNotice(
        result.sent > 0
          ? `Test sent to ${result.sent} device endpoint${result.sent === 1 ? '' : 's'}${result.failed ? `, ${result.failed} failed` : ''}.`
          : result.failed > 0
            ? `Test failed for ${result.failed} endpoint${result.failed === 1 ? '' : 's'}.`
            : 'No devices registered yet — open MailX on Android with an ntfy distributor installed.',
      )
    } catch (err) {
      setPushNotice(err instanceof Error ? err.message : 'Could not send the test notification.')
    } finally {
      setPushBusy(false)
    }
  }

  function toggleSelected(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function runBulk(action: BulkAction) {
    if (selectedIds.size === 0 || bulkBusy) return
    setBulkBusy(true)
    setActionError(null)
    try {
      const result = await apiBulkMessages([...selectedIds], action)
      setSelectedIds(new Set())
      if (action === 'archive' || action === 'trash') {
        setSelectMode(false)
        setMessageId(null)
      }
      setSentNotice(
        `${result.updated} message${result.updated === 1 ? '' : 's'} updated${result.failed ? ` · ${result.failed} failed` : ''}.`,
      )
      window.setTimeout(() => setSentNotice(null), 4000)
      void queryClient.invalidateQueries({ queryKey: ['messages'] })
      void queryClient.invalidateQueries({ queryKey: ['folders', account.id] })
      void queryClient.invalidateQueries({ queryKey: ['search'] })
      window.setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: ['messages'] })
        void queryClient.invalidateQueries({ queryKey: ['folders', account.id] })
      }, 2500)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update the selected messages.')
    } finally {
      setBulkBusy(false)
    }
  }

  async function handleMove(current: MessageDetail, folderId: string) {
    if (!folderId) return
    setActionError(null)
    try {
      await apiMoveMessage(current.id, folderId)
      setMessageId(null)
      setSentNotice('Message moved.')
      window.setTimeout(() => setSentNotice(null), 4000)
      void queryClient.invalidateQueries({ queryKey: ['messages'] })
      void queryClient.invalidateQueries({ queryKey: ['folders', account.id] })
      void queryClient.invalidateQueries({ queryKey: ['search'] })
      window.setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: ['messages'] })
        void queryClient.invalidateQueries({ queryKey: ['folders', account.id] })
      }, 2500)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not move the message.')
    }
  }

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
        activeFolderId ? queryClient.invalidateQueries({ queryKey: ['messages', activeFolderId] }) : null,
      ])
      setSyncing(false)
    }, 1600)
  }

  function selectFolder(id: string) {
    setFolderId(id)
    setMessageId(null)
    setSearchInput('')
    setSearchTerm('')
  }

  function openCompose() {
    const sig = userSettings.signature.trim()
    setComposer({
      title: 'Compose',
      to: '',
      cc: '',
      subject: '',
      text: sig ? `\n\n${sig}` : '',
      inReplyTo: null,
      draftMessageId: null,
    })
  }

  function openEditDraft(current: MessageDetail) {
    setComposer({
      title: 'Edit draft',
      to: addressList(current.to),
      cc: addressList(current.cc),
      subject: current.subject,
      text: current.bodyText ?? '',
      inReplyTo: null,
      draftMessageId: current.messageId,
    })
  }

  function openReply(current: MessageDetail, mode: 'reply' | 'replyAll' | 'forward') {
    const from = current.from[0]
    const ownEmail = account.email.toLowerCase()
    const fromEmail = from ? oneAddress(from) : ''
    const ccList =
      mode === 'replyAll'
        ? [...current.to, ...current.cc]
            .filter(
              (address) =>
                address.email.toLowerCase() !== ownEmail &&
                address.email.toLowerCase() !== (from?.email.toLowerCase() ?? ''),
            )
            .map(oneAddress)
        : []
    const quote = current.bodyText ?? ''
    const quoted =
      mode === 'forward'
        ? [
            '',
            '',
            '---------- Forwarded message ----------',
            `From: ${fromEmail}`,
            `Date: ${new Date(current.date).toLocaleString()}`,
            `Subject: ${current.subject}`,
            `To: ${addressList(current.to)}`,
            '',
            quote,
          ].join('\n')
        : [
            '',
            '',
            `On ${new Date(current.date).toLocaleString()}, ${fromEmail} wrote:`,
            ...quote.split('\n').map((line) => `> ${line}`),
          ].join('\n')
    const sig = userSettings.signature.trim()
    setComposer({
      title: mode === 'forward' ? 'Forward' : mode === 'replyAll' ? 'Reply all' : 'Reply',
      to: mode === 'forward' ? '' : fromEmail,
      cc: ccList.join(', '),
      subject:
        mode === 'forward' ? forwardSubject(current.subject) : replySubject(current.subject),
      text: sig ? `${sig}\n${quoted}` : quoted,
      inReplyTo: mode === 'forward' ? null : current.messageId,
    })
  }

  async function handleSnooze(
    current: MessageDetail,
    input: { minutes?: number; until?: string },
  ) {
    setActionError(null)
    try {
      const result = await apiSnoozeMessage(current.id, input)
      setMessageId(null)
      setCustomSnoozeAt('')
      setSentNotice(
        `Message snoozed until ${new Date(result.snoozeUntil).toLocaleString(undefined, {
          dateStyle: 'medium',
          timeStyle: 'short',
        })}.`,
      )
      window.setTimeout(() => setSentNotice(null), 4500)
      void queryClient.invalidateQueries({ queryKey: ['messages'] })
      void queryClient.invalidateQueries({ queryKey: ['folders', account.id] })
      void queryClient.invalidateQueries({ queryKey: ['search'] })
      window.setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: ['messages'] })
        void queryClient.invalidateQueries({ queryKey: ['folders', account.id] })
      }, 2500)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not snooze the message.')
    }
  }

  async function handleUnsnooze(current: MessageDetail) {
    setActionError(null)
    try {
      await apiUnsnoozeMessage(current.id)
      setMessageId(null)
      setSentNotice('Message returned from Snoozed.')
      window.setTimeout(() => setSentNotice(null), 4500)
      void queryClient.invalidateQueries({ queryKey: ['messages'] })
      void queryClient.invalidateQueries({ queryKey: ['folders', account.id] })
      void queryClient.invalidateQueries({ queryKey: ['search'] })
      window.setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: ['messages'] })
        void queryClient.invalidateQueries({ queryKey: ['folders', account.id] })
      }, 2500)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not return the message.')
    }
  }

  async function createApiToken() {
    const name = newTokenName.trim()
    if (!name) {
      setSettingsNotice('Enter a token name.')
      return
    }
    setSettingsBusy(true)
    setSettingsNotice(null)
    try {
      const result = await apiCreateToken({
        name,
        scope: newTokenScope,
        ...(newTokenExpiry ? { expiresInDays: Number(newTokenExpiry) } : {}),
      })
      setNewPlainToken(result.plainToken)
      setNewTokenName('')
      await queryClient.invalidateQueries({ queryKey: ['tokens'] })
      setSettingsNotice('API token created — copy it now; it will not be shown again.')
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : 'Could not create the token.')
    } finally {
      setSettingsBusy(false)
    }
  }

  async function revokeApiToken(id: string) {
    setSettingsBusy(true)
    setSettingsNotice(null)
    try {
      await apiRevokeToken(id)
      await queryClient.invalidateQueries({ queryKey: ['tokens'] })
      setSettingsNotice('API token revoked.')
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : 'Could not revoke the token.')
    } finally {
      setSettingsBusy(false)
    }
  }

  async function revokeSession(id: string) {
    setSettingsBusy(true)
    setSettingsNotice(null)
    try {
      await apiRevokeSession(id)
      await queryClient.invalidateQueries({ queryKey: ['sessions'] })
      setSettingsNotice('Session signed out.')
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : 'Could not revoke the session.')
    } finally {
      setSettingsBusy(false)
    }
  }

  async function revokeOtherSessions() {
    const others = sessionsList.filter((session) => !session.current)
    if (others.length === 0) return
    setSettingsBusy(true)
    setSettingsNotice(null)
    try {
      let revoked = 0
      for (const session of others) {
        await apiRevokeSession(session.id)
        revoked += 1
      }
      await queryClient.invalidateQueries({ queryKey: ['sessions'] })
      setSettingsNotice(`Signed out ${revoked} other session${revoked === 1 ? '' : 's'}.`)
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : 'Could not revoke the sessions.')
    } finally {
      setSettingsBusy(false)
    }
  }

  async function createTemplate() {
    const name = templateName.trim()
    if (!name) {
      setSettingsNotice('Enter a template name.')
      return
    }
    setSettingsBusy(true)
    setSettingsNotice(null)
    try {
      if (editingTemplateId) {
        await apiUpdateTemplate(editingTemplateId, {
          name,
          subject: templateSubject,
          body: templateBody,
        })
      } else {
        await apiCreateTemplate({
          name,
          subject: templateSubject,
          body: templateBody,
        })
      }
      setTemplateName('')
      setTemplateSubject('')
      setTemplateBody('')
      setEditingTemplateId(null)
      await queryClient.invalidateQueries({ queryKey: ['templates'] })
      setSettingsNotice(editingTemplateId ? 'Template updated.' : 'Template saved.')
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : 'Could not save the template.')
    } finally {
      setSettingsBusy(false)
    }
  }

  function beginEditTemplate(template: TemplateDto) {
    setEditingTemplateId(template.id)
    setTemplateName(template.name)
    setTemplateSubject(template.subject)
    setTemplateBody(template.body)
    setSettingsNotice(null)
  }

  function cancelEditTemplate() {
    setEditingTemplateId(null)
    setTemplateName('')
    setTemplateSubject('')
    setTemplateBody('')
  }

  async function deleteTemplate(id: string) {
    setSettingsBusy(true)
    setSettingsNotice(null)
    try {
      await apiDeleteTemplate(id)
      if (editingTemplateId === id) cancelEditTemplate()
      await queryClient.invalidateQueries({ queryKey: ['templates'] })
      setSettingsNotice('Template deleted.')
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : 'Could not delete the template.')
    } finally {
      setSettingsBusy(false)
    }
  }

  function useTemplate(template: TemplateDto) {
    const sig = userSettings.signature.trim()
    setShowSettings(false)
    setComposer({
      title: 'Compose',
      to: '',
      cc: '',
      subject: template.subject,
      text: sig ? `${template.body}\n\n${sig}` : template.body,
      inReplyTo: null,
      draftMessageId: null,
    })
  }

  async function exportData() {
    setSettingsNotice(null)
    try {
      const data = await apiExportData()
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `mailx-export-${new Date().toISOString().slice(0, 10)}.json`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
      setSettingsNotice('Settings and templates exported.')
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : 'Could not export data.')
    }
  }

  async function importDataFile(file: File) {
    setSettingsBusy(true)
    setSettingsNotice(null)
    try {
      const text = await file.text()
      const parsed: unknown = JSON.parse(text)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Import file must be a JSON object.')
      }
      const result = await apiImportData(parsed)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['settings'] }),
        queryClient.invalidateQueries({ queryKey: ['templates'] }),
      ])
      setSettingsNotice(
        `Imported ${result.templatesImported} template${result.templatesImported === 1 ? '' : 's'}${
          result.settingsUpdated ? ' and updated settings' : ''
        }.`,
      )
    } catch (err) {
      setSettingsNotice(
        err instanceof Error ? err.message : 'Could not import data — check the JSON file.',
      )
    } finally {
      setSettingsBusy(false)
    }
  }

  function openSettings() {
    setSettingsDraft({
      signature: userSettings.signature,
      theme: userSettings.theme,
    })
    setSettingsNotice(null)
    setNewPlainToken(null)
    setShowSettings(true)
  }

  async function saveSettings(event: FormEvent) {
    event.preventDefault()
    if (settingsBusy) return
    setSettingsBusy(true)
    setSettingsNotice(null)
    try {
      const result = await apiUpdateSettings({
        signature: settingsDraft.signature,
        theme: settingsDraft.theme,
      })
      queryClient.setQueryData(['settings'], result)
      applyThemePreference(result.settings.theme)
      setSettingsNotice('Settings saved.')
      window.setTimeout(() => setSettingsNotice(null), 3000)
    } catch (err) {
      setSettingsNotice(err instanceof Error ? err.message : 'Could not save settings.')
    } finally {
      setSettingsBusy(false)
    }
  }

  async function handleDraftSaved() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['accounts'] }),
      queryClient.invalidateQueries({ queryKey: ['folders', account.id] }),
      activeFolderId ? queryClient.invalidateQueries({ queryKey: ['messages', activeFolderId] }) : null,
    ])
    window.setTimeout(() => {
      void queryClient.invalidateQueries({ queryKey: ['accounts'] })
      void queryClient.invalidateQueries({ queryKey: ['folders', account.id] })
      if (activeFolderId) void queryClient.invalidateQueries({ queryKey: ['messages', activeFolderId] })
    }, 2500)
  }

  function refreshMailboxSoon() {
    void queryClient.invalidateQueries({ queryKey: ['accounts'] })
    void queryClient.invalidateQueries({ queryKey: ['folders', account.id] })
    if (activeFolderId) void queryClient.invalidateQueries({ queryKey: ['messages', activeFolderId] })
  }

  async function handleSent() {
    setComposer(null)
    setSentNotice('Message sent through Zoho Mail.')
    window.setTimeout(() => setSentNotice(null), 5000)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['accounts'] }),
      queryClient.invalidateQueries({ queryKey: ['folders', account.id] }),
      activeFolderId ? queryClient.invalidateQueries({ queryKey: ['messages', activeFolderId] }) : null,
    ])
    window.setTimeout(() => {
      void queryClient.invalidateQueries({ queryKey: ['accounts'] })
      void queryClient.invalidateQueries({ queryKey: ['folders', account.id] })
      if (activeFolderId) void queryClient.invalidateQueries({ queryKey: ['messages', activeFolderId] })
    }, 3500)
  }

  async function handleSendResult(result: SendMessageResult, subject: string) {
    setComposer(null)
    void queryClient.invalidateQueries({ queryKey: ['scheduled-sends'] })
    if (result.sent) {
      await handleSent()
      return
    }
    const undoMs = result.undoSeconds ? result.undoSeconds * 1000 : null
    if (undoMs !== null) {
      setUndoSend({ id: result.scheduledId, subject: subject || '(no subject)' })
      setSentNotice(null)
      undoTimerRef.current = window.setTimeout(() => {
        setUndoSend(null)
        refreshMailboxSoon()
        void queryClient.invalidateQueries({ queryKey: ['scheduled-sends'] })
      }, undoMs + 1200)
    } else {
      setSentNotice(
        `Message scheduled for ${new Date(result.scheduledFor).toLocaleString(undefined, {
          dateStyle: 'medium',
          timeStyle: 'short',
        })}.`,
      )
      window.setTimeout(() => setSentNotice(null), 5000)
    }
    refreshMailboxSoon()
  }

  async function undoQueuedSend() {
    if (!undoSend) return
    const pending = undoSend
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current)
    try {
      await apiCancelScheduledSend(pending.id)
      setUndoSend(null)
      setSentNotice('Send cancelled — message was not delivered.')
      window.setTimeout(() => setSentNotice(null), 4500)
    } catch (err) {
      setUndoSend(null)
      setSentNotice(
        err instanceof ApiError ? err.message : 'Too late to undo — the message may already be sent.',
      )
    }
    void queryClient.invalidateQueries({ queryKey: ['scheduled-sends'] })
  }

  async function createFolder() {
    const name = newFolderName.trim()
    if (!name || folderBusy) return
    setFolderBusy(true)
    try {
      const result = await apiCreateFolder(account.id, name)
      setNewFolderName('')
      setNewFolderOpen(false)
      await queryClient.invalidateQueries({ queryKey: ['folders', account.id] })
      if (result.folderId) selectFolder(result.folderId)
    } catch (err) {
      setSentNotice(err instanceof ApiError ? err.message : 'Could not create the folder.')
      window.setTimeout(() => setSentNotice(null), 5000)
    } finally {
      setFolderBusy(false)
    }
  }

  async function saveFilter() {
    if (filterBusy) return
    setFilterBusy(true)
    setSettingsNotice(null)
    try {
      await apiCreateFilter({
        name: filterName.trim() || undefined,
        accountId: account.id,
        fromContains: filterFrom.trim() || undefined,
        subjectContains: filterSubject.trim() || undefined,
        actionMoveToPath: filterTrash ? null : filterMoveTo.trim() || null,
        actionTrash: filterTrash || undefined,
        actionMarkRead: filterMarkRead || undefined,
        actionStar: filterStar || undefined,
      })
      setFilterName('')
      setFilterFrom('')
      setFilterSubject('')
      setFilterMoveTo('')
      setFilterTrash(false)
      setFilterMarkRead(false)
      setFilterStar(false)
      await queryClient.invalidateQueries({ queryKey: ['filters'] })
      setSettingsNotice('Filter saved — applies to new INBOX mail from the next sync.')
    } catch (err) {
      setSettingsNotice(err instanceof ApiError ? err.message : 'Could not save the filter.')
    } finally {
      setFilterBusy(false)
    }
  }

  async function toggleFilter(id: string, enabled: boolean) {
    setFilterBusy(true)
    try {
      await apiUpdateFilter(id, { enabled })
      await queryClient.invalidateQueries({ queryKey: ['filters'] })
    } catch (err) {
      setSettingsNotice(err instanceof ApiError ? err.message : 'Could not update the filter.')
    } finally {
      setFilterBusy(false)
    }
  }

  async function removeFilter(id: string) {
    setFilterBusy(true)
    try {
      await apiDeleteFilter(id)
      await queryClient.invalidateQueries({ queryKey: ['filters'] })
    } catch (err) {
      setSettingsNotice(err instanceof ApiError ? err.message : 'Could not delete the filter.')
    } finally {
      setFilterBusy(false)
    }
  }

  async function cancelScheduled(id: string) {
    setSettingsBusy(true)
    try {
      await apiCancelScheduledSend(id)
      await queryClient.invalidateQueries({ queryKey: ['scheduled-sends'] })
      setSettingsNotice('Scheduled send cancelled.')
    } catch (err) {
      setSettingsNotice(err instanceof ApiError ? err.message : 'Could not cancel it.')
    } finally {
      setSettingsBusy(false)
    }
  }

  async function retryScheduled(id: string) {
    setSettingsBusy(true)
    try {
      await apiRetryScheduledSend(id)
      await queryClient.invalidateQueries({ queryKey: ['scheduled-sends'] })
      setSettingsNotice('Scheduled send will retry shortly.')
    } catch (err) {
      setSettingsNotice(err instanceof ApiError ? err.message : 'Could not retry it.')
    } finally {
      setSettingsBusy(false)
    }
  }

  async function beginTotpSetup() {
    setMfaBusy(true)
    setMfaNotice(null)
    setTotpRecoveryCodes(null)
    try {
      const setup = await apiTotpSetup()
      setTotpSetup(setup)
    } catch (err) {
      setMfaNotice(err instanceof ApiError ? err.message : 'Could not start 2FA setup.')
    } finally {
      setMfaBusy(false)
    }
  }

  async function enableTotp() {
    const code = totpCode.trim()
    if (!code || mfaBusy) return
    setMfaBusy(true)
    setMfaNotice(null)
    try {
      const result = await apiTotpEnable(code)
      setTotpRecoveryCodes(result.recoveryCodes)
      setTotpSetup(null)
      setTotpCode('')
      setMfaNotice('Two-factor authentication enabled. Save these recovery codes somewhere safe.')
      await queryClient.invalidateQueries({ queryKey: ['mfa'] })
    } catch (err) {
      setMfaNotice(err instanceof ApiError ? err.message : 'That code did not work.')
    } finally {
      setMfaBusy(false)
    }
  }

  async function disableTotp() {
    const code = totpCode.trim()
    if (!code || mfaBusy) return
    setMfaBusy(true)
    setMfaNotice(null)
    try {
      await apiTotpDisable(code)
      setTotpCode('')
      setTotpSetup(null)
      setTotpRecoveryCodes(null)
      setMfaNotice('Two-factor authentication disabled.')
      await queryClient.invalidateQueries({ queryKey: ['mfa'] })
    } catch (err) {
      setMfaNotice(err instanceof ApiError ? err.message : 'That code did not work.')
    } finally {
      setMfaBusy(false)
    }
  }

  async function addPasskey() {
    if (mfaBusy) return
    setMfaBusy(true)
    setMfaNotice(null)
    try {
      const { challengeId, options } = await apiPasskeyRegisterOptions()
      const credential = await startRegistration({
        optionsJSON: options as unknown as Parameters<typeof startRegistration>[0]['optionsJSON'],
      })
      await apiPasskeyRegisterVerify(
        challengeId,
        credential as unknown as Record<string, unknown>,
        passkeyName.trim() || undefined,
      )
      setPasskeyName('')
      setMfaNotice('Passkey registered.')
      await queryClient.invalidateQueries({ queryKey: ['mfa'] })
    } catch (err) {
      setMfaNotice(
        err instanceof ApiError
          ? err.message
          : 'Passkey registration was cancelled or is not supported in this browser.',
      )
    } finally {
      setMfaBusy(false)
    }
  }

  async function removePasskey(id: string) {
    setMfaBusy(true)
    setMfaNotice(null)
    try {
      await apiDeletePasskey(id)
      setMfaNotice('Passkey removed.')
      await queryClient.invalidateQueries({ queryKey: ['mfa'] })
    } catch (err) {
      setMfaNotice(err instanceof ApiError ? err.message : 'Could not remove the passkey.')
    } finally {
      setMfaBusy(false)
    }
  }

  async function importMailFile(file: File) {
    if (mailImportBusy) return
    setMailImportBusy(true)
    setSettingsNotice(null)
    try {
      const upload = await apiUploadAttachment(file)
      const result = await apiImportMail(upload.id, account.id)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['folders', account.id] }),
        queryClient.invalidateQueries({ queryKey: ['messages', activeFolderId] }),
      ])
      setSettingsNotice(
        `Imported ${result.imported} message${result.imported === 1 ? '' : 's'}${
          result.failed ? ` (${result.failed} failed)` : ''
        } into ${folders.find((item) => item.id === result.folderId)?.name ?? 'INBOX'}.`,
      )
    } catch (err) {
      setSettingsNotice(
        err instanceof ApiError ? err.message : 'Could not import that archive — try a .mbox or .eml file.',
      )
    } finally {
      setMailImportBusy(false)
    }
  }

  const baseItems = searching ? (searchQuery.data?.items ?? []) : (messagesQuery.data?.items ?? [])
  const extraItems = searching ? searchExtra : folderExtra
  const items = [...baseItems, ...extraItems]
  const pendingSummary = messageId
    ? items.find((item) => item.id === messageId) ?? null
    : null
  const total = searching ? (searchQuery.data?.total ?? items.length) : (messagesQuery.data?.total ?? activeFolder?.totalCount ?? 0)
  const nextCursor = searching
    ? (searchCursor ?? searchQuery.data?.nextCursor ?? null)
    : (folderCursor ?? messagesQuery.data?.nextCursor ?? null)

  async function loadMoreMessages() {
    if (loadingMore || !nextCursor || (!searching && !activeFolderId)) return
    setLoadingMore(true)
    setActionError(null)
    try {
      const res = searching
        ? await apiSearch(searchTerm, 50, nextCursor)
        : await apiMessages(activeFolderId as string, 50, nextCursor)
      if (searching) {
        setSearchExtra((prev) => [...prev, ...res.items])
        setSearchCursor(res.nextCursor ?? null)
      } else {
        setFolderExtra((prev) => [...prev, ...res.items])
        setFolderCursor(res.nextCursor ?? null)
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not load more messages.')
    } finally {
      setLoadingMore(false)
    }
  }
  const errorMessage =
    (foldersQuery.error instanceof Error && foldersQuery.error.message) ||
    (messagesQuery.error instanceof Error && messagesQuery.error.message) ||
    (searchQuery.error instanceof Error && searchQuery.error.message) ||
    (messageQuery.error instanceof Error && messageQuery.error.message) ||
    account.lastSyncError ||
    null

  // Keyboard shortcuts: j/k move cursor, Enter opens, c compose, r reply,
  // e archive, / searches, Escape backs out. Ignored while typing.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target
      if (
        target instanceof HTMLElement &&
        (target.closest('input, textarea, select, [contenteditable="true"]') ||
          target.isContentEditable)
      ) {
        return
      }
      if (composer || showNotifications || showSettings || showAddAccount) return
      if (event.key === 'c') {
        event.preventDefault()
        openCompose()
        return
      }
      if (event.key === '/') {
        event.preventDefault()
        searchRef.current?.focus()
        return
      }
      if (event.key === 'j' || event.key === 'k') {
        if (items.length === 0) return
        event.preventDefault()
        setCursorIndex((current) => {
          if (current < 0) return event.key === 'j' ? 0 : items.length - 1
          return event.key === 'j'
            ? Math.min(items.length - 1, current + 1)
            : Math.max(0, current - 1)
        })
        return
      }
      if (event.key === 'Enter' && cursorIndex >= 0 && items[cursorIndex]) {
        event.preventDefault()
        const targetItem = items[cursorIndex]
        if (selectMode) toggleSelected(targetItem.id)
        else setMessageId(targetItem.id)
        return
      }
      if (event.key === 'Escape') {
        if (messageId) {
          event.preventDefault()
          setMessageId(null)
        } else if (selectMode) {
          event.preventDefault()
          setSelectMode(false)
          setSelectedIds(new Set())
        }
        return
      }
      if (!detail) return
      if (event.key === 'r') {
        event.preventDefault()
        openReply(detail, 'reply')
      } else if (event.key === 'e') {
        const role = folders.find((folder) => folder.id === detail.folderId)?.role ?? 'other'
        if (['inbox', 'notification', 'other'].includes(role)) {
          event.preventDefault()
          void handleArchive(detail)
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  useEffect(() => {
    if (cursorIndex >= items.length) setCursorIndex(items.length > 0 ? items.length - 1 : -1)
  }, [items.length, cursorIndex])

  useEffect(() => {
    if (cursorIndex < 0) return
    document.querySelector('.mx-msg.is-cursor')?.scrollIntoView({ block: 'nearest' })
  }, [cursorIndex])

  return (
    <div className={`mx-mail${messageId ? ' reading' : ''}`}>
      <div className="mx-limebg" aria-hidden="true" />
      <div className="mx-grain" aria-hidden="true" />
      {!online ? (
        <div className="mx-offline-banner" role="status">
          You're offline — showing cached folders, messages and opened attachments. Sending,
          syncing and actions need a connection.
        </div>
      ) : null}
      <header className="mx-topbar">
        <div className="mx-topbar-brand">
          <img src="/favicon.svg" alt="" width={36} height={36} />
          <div className="mx-wordmark">
            MAILX<sup>°04</sup>
          </div>
        </div>
        <form
          className="mx-search mx-topbar-search"
          role="search"
          onSubmit={(event) => {
            event.preventDefault()
            setSearchTerm(searchInput.trim())
            setMessageId(null)
          }}
        >
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="M15.5 15.5 21 21" />
          </svg>
          <input
            ref={searchRef}
            className="mx-input"
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="SEARCH INBOX — TRY 'FROM:' OR 'IS:UNREAD'"
            aria-label="Search mail"
          />
          {searching || searchInput ? (
            <button
              type="button"
              className="mx-search-clear"
              aria-label="Clear search"
              onClick={() => {
                setSearchInput('')
                setSearchTerm('')
              }}
            >
              ×
            </button>
          ) : (
            <span className="mx-search-kbd" aria-hidden="true">/</span>
          )}
        </form>
        <div className="mx-topbar-right">
          <span className="mx-sync-chip" title={account.lastSyncError ?? undefined}>
            <i />
            SYNCED {formatRelative(account.lastSyncAt)}
          </span>
          <ThemeToggle
            onChange={(pref) => {
              applyThemePreference(pref)
              void apiUpdateSettings({ signature: userSettings.signature, theme: pref })
                .then((result) => {
                  queryClient.setQueryData(['settings'], result)
                  setSettingsDraft((current) => ({ ...current, theme: result.settings.theme }))
                })
                .catch((err) => {
                  setActionError(
                    err instanceof Error ? err.message : 'Could not save appearance.',
                  )
                })
            }}
          />
          <button className="mx-btn mx-btn-primary mx-topbar-compose" type="button" onClick={openCompose}>
            COMPOSE <span>+</span>
          </button>
          <span className="mx-topbar-avatar" title={account.email}>
            {initialsFromName(account.displayName || account.email)}
          </span>
        </div>
      </header>
      <div className="mx-workspace">
      {mobileSidebarOpen ? (
        <button
          type="button"
          className="mx-sidebar-backdrop"
          aria-label="Close mailbox menu"
          onClick={() => setMobileSidebarOpen(false)}
        />
      ) : null}
      <aside
        className={`mx-sidebar${mobileSidebarOpen ? ' is-open' : ''}`}
        aria-label="Mailbox"
      >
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
        {accounts.length > 1 ? (
          <select
            className="mx-account-select"
            value={account.id}
            aria-label="Switch Zoho account"
            onChange={(event) => {
              onSelectAccount(event.target.value)
              setMobileSidebarOpen(false)
            }}
          >
            {accounts.map((item) => (
              <option key={item.id} value={item.id}>
                {item.email}
              </option>
            ))}
          </select>
        ) : null}
        <button
          className="mx-add-account-btn"
          type="button"
          onClick={() => {
            setShowAddAccount(true)
            setMobileSidebarOpen(false)
          }}
        >
          + Add Zoho account
        </button>

        <button className="mx-btn mx-btn-primary mx-compose-btn" type="button" onClick={openCompose}>
          Compose
        </button>

        <nav className="mx-folders" aria-label="Folders">
          <p className="mx-folders-label">Mailboxes</p>
          {foldersQuery.isPending ? (
            <p className="mx-side-note">Loading folders…</p>
          ) : folders.length === 0 ? (
            <p className="mx-side-note">Syncing folders from Zoho…</p>
          ) : (
            folders.map((folder) => (
              <button
                key={folder.id}
                type="button"
                className={`mx-folder${folder.id === activeFolderId ? ' is-active' : ''}`}
                onClick={() => selectFolder(folder.id)}
                aria-current={folder.id === activeFolderId ? 'true' : undefined}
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
          {newFolderOpen ? (
            <div className="mx-new-folder">
              <input
                className="mx-input"
                placeholder="New folder name"
                value={newFolderName}
                onChange={(event) => setNewFolderName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    void createFolder()
                  } else if (event.key === 'Escape') {
                    setNewFolderOpen(false)
                  }
                }}
                disabled={folderBusy}
                aria-label="New folder name"
              />
              <button
                type="button"
                className="mx-btn mx-btn-ghost mx-btn-tiny"
                onClick={() => void createFolder()}
                disabled={folderBusy || !newFolderName.trim()}
              >
                {folderBusy ? 'Creating…' : 'Create'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="mx-new-folder-toggle"
              onClick={() => setNewFolderOpen(true)}
              disabled={folderBusy}
            >
              + New folder
            </button>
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
          <p className="mx-keys-hint" aria-hidden="true">
            j/k move · Enter open · c compose · r reply · e archive
          </p>
          <button
            className="mx-btn mx-btn-ghost"
            type="button"
            onClick={() => {
              setPushNotice(null)
              setShowNotifications(true)
              setMobileSidebarOpen(false)
            }}
          >
            Notifications
          </button>
          <button
            className="mx-btn mx-btn-ghost"
            type="button"
            onClick={() => {
              openSettings()
              setMobileSidebarOpen(false)
            }}
          >
            Settings
          </button>
          <button className="mx-btn mx-btn-ghost" type="button" onClick={onSignOut} disabled={signingOut}>
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </aside>

      <section className="mx-listpane" aria-label="Messages">
        <header className="mx-listhead">
          <div className="mx-mobilebar">
            <span className="mx-mobilebar-left">
              <button
                type="button"
                className="mx-mobile-menu"
                aria-label="Open mailbox menu"
                onClick={() => setMobileSidebarOpen(true)}
              >
                ☰
              </button>
              <span className="mx-brand-mini">
                <img src="/favicon.svg" alt="" width={24} height={24} /> MailX
              </span>
            </span>
            <button className="mx-btn mx-btn-ghost mx-btn-tiny" type="button" onClick={onSignOut}>
              Sign out
            </button>
          </div>
          <div className="mx-listhead-row">
            <h1>{searching ? 'Search' : (activeFolder?.name ?? 'Mail')}</h1>
            {searching ? null : (
              <span className="mx-sticker" aria-hidden="true">
                <b>{folders.find((folder) => folder.id === activeFolderId)?.unreadCount ?? 0}</b>
                UNREAD
              </span>
            )}
            <div className="mx-listhead-actions">
              <span className="mx-count">
                {searching ? `${total} results` : `${total} messages`}
              </span>
              <button
                type="button"
                className="mx-btn mx-btn-ghost mx-btn-tiny"
                onClick={() => {
                  setSelectMode((value) => !value)
                  setSelectedIds(new Set())
                }}
              >
                {selectMode ? 'Done' : 'Select'}
              </button>
            </div>
          </div>
          {selectMode ? (
            <div className="mx-bulkbar" role="toolbar" aria-label="Bulk actions">
              <span className="mx-bulk-count">{selectedIds.size} selected</span>
              {(
                [
                  ['archive', 'Archive'],
                  ['trash', 'Trash'],
                  ['read', 'Read'],
                  ['unread', 'Unread'],
                  ['star', 'Star'],
                  ['unstar', 'Unstar'],
                ] as Array<[BulkAction, string]>
              ).map(([action, label]) => (
                <button
                  key={action}
                  type="button"
                  className="mx-btn mx-btn-ghost mx-btn-tiny"
                  disabled={selectedIds.size === 0 || bulkBusy}
                  onClick={() => runBulk(action)}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}
          <label className="mx-folder-select">
            <span className="mx-visually-hidden">Folder</span>
            <select
              value={activeFolderId ?? ''}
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

        {undoSend ? (
          <p className="mx-notice mx-undo-notice" role="status">
            Sending “{undoSend.subject}”…{' '}
            <button type="button" className="mx-link" onClick={() => void undoQueuedSend()}>
              Undo
            </button>
          </p>
        ) : null}
        {sentNotice ? (
          <p className="mx-notice" role="status">
            {sentNotice}
          </p>
        ) : null}

        {errorMessage ? (
          <p className="mx-error mx-inline-error" role="alert">
            {errorMessage}
          </p>
        ) : null}

        <div className="mx-msglist">
          {searching ? (
            searchQuery.isPending ? (
              <p className="mx-list-note">Searching your mail…</p>
            ) : items.length === 0 ? (
              <div className="mx-list-empty">
                <strong>No matches</strong>
                <p>Try different words or operators like from:, subject:, is:unread, has:attachment, in:inbox.</p>
              </div>
            ) : null
          ) : null}
          {!searching && (!activeFolderId || foldersQuery.isPending) ? (
            <p className="mx-list-note">Loading…</p>
          ) : !searching && messagesQuery.isPending ? (
            <p className="mx-list-note">Loading messages…</p>
          ) : !searching && items.length === 0 ? (
            <div className="mx-list-empty">
              <strong>No messages yet</strong>
              <p>
                {account.lastSyncAt
                  ? 'This folder is empty, or the first sync is still running — hit Sync now.'
                  : 'The first Zoho sync is running; messages will appear here shortly.'}
              </p>
            </div>
          ) : (
            items.map((m, index) => (
              <button
                key={m.id}
                type="button"
                className={`mx-msg${m.seen ? '' : ' is-unread'}${m.id === messageId && !selectMode ? ' is-selected' : ''}${selectedIds.has(m.id) ? ' is-checked' : ''}${index === cursorIndex ? ' is-cursor' : ''}`}
                onClick={() => {
                  cancelMessagePrefetch()
                  if (selectMode) toggleSelected(m.id)
                  else setMessageId(m.id)
                }}
                onPointerEnter={() => {
                  if (!selectMode) scheduleMessagePrefetch(m)
                }}
                onPointerLeave={cancelMessagePrefetch}
                onFocus={() => {
                  if (!selectMode) scheduleMessagePrefetch(m)
                }}
                onBlur={cancelMessagePrefetch}
              >
                <span className="mx-msg-top">
                  <span className="mx-msg-from">
                    {selectMode ? (
                      <span className="mx-select-dot" aria-hidden="true">
                        {selectedIds.has(m.id) ? '✓' : ''}
                      </span>
                    ) : null}
                    {m.seen ? null : <i className="mx-dot" aria-label="Unread" />}
                    {senderLabel(m.from)}
                  </span>
                  {searching ? (
                    <span className="mx-msg-folder">
                      {folders.find((f) => f.id === m.folderId)?.name ?? ''}
                    </span>
                  ) : null}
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
          {nextCursor ? (
            <button
              type="button"
              className="mx-btn mx-btn-ghost mx-load-more"
              onClick={() => void loadMoreMessages()}
              disabled={loadingMore}
            >
              {loadingMore ? 'Loading more…' : 'Load more messages'}
            </button>
          ) : null}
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
          pendingSummary ? (
            <article className="mx-reader-doc">
              <div className="mx-reader-head">
                <button className="mx-back" type="button" onClick={() => setMessageId(null)}>
                  ← Back
                </button>
                <h2>{pendingSummary.subject}</h2>
                <div className="mx-reader-meta">
                  <div>
                    <strong>{senderLabel(pendingSummary.from)}</strong>{' '}
                    <span className="mx-meta-mail">{pendingSummary.from[0]?.email}</span>
                  </div>
                  <div className="mx-meta-line">
                    {new Date(pendingSummary.date).toLocaleString(undefined, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </div>
                </div>
              </div>
              <p className="mx-list-note">Opening message…</p>
            </article>
          ) : (
            <div className="mx-reader-empty">
              <p>Opening message…</p>
            </div>
          )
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
                {contactNotice ? (
                  <div className="mx-meta-line" role="status">
                    {contactNotice}
                  </div>
                ) : null}
              </div>
            </div>

            <div className="mx-reader-actions">
              <button
                className="mx-btn mx-btn-ghost mx-btn-tiny"
                type="button"
                onClick={() => handleToggleStar(detail)}
              >
                {detail.starred ? '★ Starred' : '☆ Star'}
              </button>
              <button
                className="mx-btn mx-btn-ghost mx-btn-tiny"
                type="button"
                onClick={() => handleToggleRead(detail)}
              >
                {detail.seen ? 'Mark unread' : 'Mark read'}
              </button>
              {detail.from[0]?.email ? (
                <button
                  className="mx-btn mx-btn-ghost mx-btn-tiny"
                  type="button"
                  disabled={contactBusyEmail === detail.from[0]?.email}
                  onClick={() => void handleAddContact(detail.from)}
                >
                  {contactBusyEmail === detail.from[0]?.email ? 'Adding…' : 'Add to ContactsX'}
                </button>
              ) : null}
              {['inbox', 'notification', 'other'].includes(
                folders.find((folder) => folder.id === detail.folderId)?.role ?? '',
              ) ? (
                <button
                  className="mx-btn mx-btn-ghost mx-btn-tiny"
                  type="button"
                  onClick={() => handleArchive(detail)}
                >
                  Archive
                </button>
              ) : null}
              <button
                className="mx-btn mx-btn-ghost mx-btn-tiny"
                type="button"
                onClick={() => handleDelete(detail)}
              >
                {folders.find((folder) => folder.id === detail.folderId)?.role === 'trash'
                  ? 'Delete forever'
                  : 'Trash'}
              </button>
              <select
                className="mx-btn mx-btn-ghost mx-btn-tiny mx-move-select"
                value=""
                aria-label="Move to folder"
                onChange={(event) => handleMove(detail, event.target.value)}
              >
                <option value="">Move to…</option>
                {folders
                  .filter((folder) => folder.id !== detail.folderId && folder.role !== 'drafts')
                  .map((folder) => (
                    <option key={folder.id} value={folder.id}>
                      {folder.name}
                    </option>
                  ))}
              </select>
              {folders.find((folder) => folder.id === detail.folderId)?.role === 'snooze' ? (
                <button
                  className="mx-btn mx-btn-ghost mx-btn-tiny"
                  type="button"
                  onClick={() => void handleUnsnooze(detail)}
                >
                  Return now
                </button>
              ) : (
                <>
                  <select
                    className="mx-btn mx-btn-ghost mx-btn-tiny mx-move-select"
                    value=""
                    aria-label="Snooze message"
                    onChange={(event) => {
                      const minutes = Number(event.target.value)
                      event.target.value = ''
                      if (minutes > 0) void handleSnooze(detail, { minutes })
                    }}
                  >
                    <option value="">Snooze…</option>
                    <option value="60">1 hour</option>
                    <option value="240">4 hours</option>
                    <option value="1440">Tomorrow (24h)</option>
                    <option value="10080">1 week</option>
                  </select>
                  <span className="mx-snooze-custom">
                    <input
                      type="datetime-local"
                      className="mx-input mx-snooze-at"
                      aria-label="Custom snooze date and time"
                      value={customSnoozeAt}
                      onChange={(event) => setCustomSnoozeAt(event.target.value)}
                    />
                    <button
                      type="button"
                      className="mx-btn mx-btn-ghost mx-btn-tiny"
                      disabled={!customSnoozeAt}
                      onClick={() =>
                        void handleSnooze(detail, {
                          until: new Date(customSnoozeAt).toISOString(),
                        })
                      }
                    >
                      Snooze until
                    </button>
                  </span>
                </>
              )}
              {folders.find((folder) => folder.id === detail.folderId)?.role === 'drafts' ? (
                <button
                  className="mx-btn mx-btn-ghost mx-btn-tiny"
                  type="button"
                  onClick={() => openEditDraft(detail)}
                >
                  Edit draft
                </button>
              ) : null}
              <button
                className="mx-btn mx-btn-ghost mx-btn-tiny mx-btn-reply mx-reply-start"
                type="button"
                onClick={() => openReply(detail, 'reply')}
              >
                Reply
              </button>
              <button
                className="mx-btn mx-btn-ghost mx-btn-tiny mx-btn-reply"
                type="button"
                onClick={() => openReply(detail, 'replyAll')}
              >
                Reply all
              </button>
              <button
                className="mx-btn mx-btn-ghost mx-btn-tiny mx-btn-reply"
                type="button"
                onClick={() => openReply(detail, 'forward')}
              >
                Forward
              </button>
            </div>

            {actionError ? (
              <p className="mx-error mx-inline-error" role="alert">
                {actionError}
              </p>
            ) : null}

            {threadItems.length > 1 ? (
              <div className="mx-threadbar" aria-label="Conversation">
                <span className="mx-thread-count">{threadItems.length} in conversation</span>
                {threadItems.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`mx-thread-item${item.id === detail.id ? ' is-current' : ''}`}
                    onClick={() => setMessageId(item.id)}
                  >
                    <span>{senderLabel(item.from)}</span>
                    <small>{formatShortDate(Date.parse(item.date))}</small>
                  </button>
                ))}
              </div>
            ) : null}

            {detail.attachments.length > 0 ? (
              <div className="mx-attachments">
                {detail.attachments.map((att) => (
                  <a
                    key={att.id}
                    className="mx-attach"
                    href={attachmentUrl(att.id)}
                    download={att.filename}
                  >
                    <span className="mx-attach-ic">
                      {(att.filename.split('.').pop() ?? 'FILE').slice(0, 3).toUpperCase()}
                    </span>
                    <span className="mx-attach-name">{att.filename}</span>
                    <span className="mx-attach-size">{formatBytes(att.sizeBytes)}</span>
                    <span className="mx-attach-open">OPEN ↗</span>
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
            <div className="mx-reader-foot" aria-hidden="true">
              <div className="mx-reader-note">
                MAILX / SECURE READ / ZOHO IMAP
                <br />
                REF {detail.id.slice(0, 8).toUpperCase()} · TLS 1.3
              </div>
              <div className="mx-reader-barcode" />
            </div>
          </article>
        )}
      </section>
        <div className="mx-lens" aria-hidden="true">
          <span className="mx-lens-ring" />
          <b>LENS 01 / FOCUS</b>
        </div>
      </div>

      {composer ? (
        <ComposerOverlay
          key={`${composer.title}:${composer.inReplyTo ?? ''}:${composer.subject}:${composer.to}`}
          accountId={account.id}
          initial={composer}
          signature={userSettings.signature}
          onClose={() => setComposer(null)}
          onSendResult={handleSendResult}
          onDraftSaved={handleDraftSaved}
        />
      ) : null}

      {showNotifications ? (
        <div
          className="mx-modal-backdrop"
          role="presentation"
          onMouseDown={() => setShowNotifications(false)}
        >
          <div
            className="mx-notify-card"
            role="dialog"
            aria-modal="true"
            aria-label="Notifications"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="mx-composer-head">
              <strong>Notifications</strong>
              <button
                type="button"
                className="mx-composer-close"
                aria-label="Close notifications"
                onClick={() => setShowNotifications(false)}
              >
                ×
              </button>
            </div>
            {pushQuery.isPending ? (
              <p className="mx-list-note">Loading notification settings…</p>
            ) : pushQuery.isError || !pushSettings ? (
              <p className="mx-error" role="alert">
                Could not load notification settings.
              </p>
            ) : (
              <div className="mx-form">
                <p className="mx-notify-note">
                  New INBOX mail is pushed through UnifiedPush over your self-hosted ntfy server
                  — no Google push. Install the ntfy app as a UnifiedPush distributor on Android
                  and sign in to MailX there to link a device.
                </p>
                <label className="mx-check">
                  <input
                    type="checkbox"
                    checked={pushSettings.enabled}
                    disabled={pushBusy}
                    onChange={(event) => void savePush({ enabled: event.target.checked })}
                  />
                  <span>New-mail push notifications</span>
                </label>
                <div className="mx-quiet-row">
                  <label className="mx-field">
                    <span>Quiet start</span>
                    <input
                      className="mx-input"
                      type="time"
                      value={quietStart}
                      disabled={pushBusy}
                      onChange={(event) => setQuietStart(event.target.value)}
                      onBlur={() => {
                        if (quietStart !== pushSettings.quietStart) void savePush({ quietStart })
                      }}
                    />
                  </label>
                  <label className="mx-field">
                    <span>Quiet end</span>
                    <input
                      className="mx-input"
                      type="time"
                      value={quietEnd}
                      disabled={pushBusy}
                      onChange={(event) => setQuietEnd(event.target.value)}
                      onBlur={() => {
                        if (quietEnd !== pushSettings.quietEnd) void savePush({ quietEnd })
                      }}
                    />
                  </label>
                </div>
                <p className="mx-meta-line">
                  {pushSettings.endpointCount} linked device endpoint
                  {pushSettings.endpointCount === 1 ? '' : 's'} · quiet hours evaluated in{' '}
                  {pushSettings.timezone}
                </p>
                <div className="mx-composer-actions">
                  <button
                    type="button"
                    className="mx-btn mx-btn-ghost"
                    disabled={pushBusy || pushSettings.endpointCount === 0}
                    onClick={() => void sendTestPush()}
                  >
                    {pushBusy ? 'Working…' : 'Send test notification'}
                  </button>
                  <button
                    type="button"
                    className="mx-btn mx-btn-primary"
                    onClick={() => setShowNotifications(false)}
                  >
                    Done
                  </button>
                </div>
                {pushNotice ? <p className="mx-notify-note">{pushNotice}</p> : null}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {showSettings ? (
        <div
          className="mx-modal-backdrop"
          role="presentation"
          onMouseDown={() => setShowSettings(false)}
        >
          <div
            className="mx-settings-card"
            role="dialog"
            aria-modal="true"
            aria-label="Settings"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="mx-composer-head">
              <strong>Settings</strong>
              <button
                type="button"
                className="mx-composer-close"
                aria-label="Close settings"
                onClick={() => setShowSettings(false)}
              >
                ×
              </button>
            </div>
            <form className="mx-form mx-settings-form" onSubmit={saveSettings}>
              <div className="mx-settings-section mx-appearance-section">
                <h3>Appearance</h3>
                <p className="mx-meta-line">
                  Paper is the light theme, Carbon is the dark theme, and System follows this
                  device.
                </p>
                <ThemeToggle
                  value={settingsDraft.theme}
                  onChange={(theme) =>
                    setSettingsDraft((current) => ({ ...current, theme }))
                  }
                />
              </div>
              <label className="mx-field">
                <span>Email signature</span>
                <textarea
                  className="mx-input mx-signature-input"
                  rows={4}
                  placeholder={'— Sent from MailX\nname@example.com'}
                  value={settingsDraft.signature}
                  onChange={(event) =>
                    setSettingsDraft((current) => ({ ...current, signature: event.target.value }))
                  }
                  disabled={settingsBusy}
                />
                <small className="mx-field-hint">
                  Added automatically at the top of new messages, replies and forwards. Leave empty for
                  no signature.
                </small>
              </label>
              <div className="mx-settings-section">
                <h3>Templates</h3>
                {templates.length === 0 ? (
                  <p className="mx-meta-line">No templates yet — save one for recurring replies.</p>
                ) : (
                  <ul className="mx-settings-list">
                    {templates.map((template) => (
                      <li key={template.id}>
                        <div>
                          <strong>{template.name}</strong>
                          {template.subject ? <small>{template.subject}</small> : null}
                        </div>
                        <span className="mx-settings-row-actions">
                          <button
                            type="button"
                            className="mx-btn mx-btn-ghost mx-btn-tiny"
                            onClick={() => useTemplate(template)}
                            disabled={settingsBusy}
                          >
                            Use
                          </button>
                          <button
                            type="button"
                            className="mx-btn mx-btn-ghost mx-btn-tiny"
                            onClick={() => beginEditTemplate(template)}
                            disabled={settingsBusy}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="mx-btn mx-btn-ghost mx-btn-tiny"
                            onClick={() => void deleteTemplate(template.id)}
                            disabled={settingsBusy}
                          >
                            Delete
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mx-template-grid">
                  <input
                    className="mx-input"
                    placeholder="Template name"
                    value={templateName}
                    onChange={(event) => setTemplateName(event.target.value)}
                    disabled={settingsBusy}
                  />
                  <input
                    className="mx-input"
                    placeholder="Subject (optional)"
                    value={templateSubject}
                    onChange={(event) => setTemplateSubject(event.target.value)}
                    disabled={settingsBusy}
                  />
                </div>
                <textarea
                  className="mx-input mx-signature-input"
                  rows={3}
                  placeholder="Template body"
                  value={templateBody}
                  onChange={(event) => setTemplateBody(event.target.value)}
                  disabled={settingsBusy}
                />
                <button
                  type="button"
                  className="mx-btn mx-btn-ghost mx-btn-tiny"
                  onClick={() => void createTemplate()}
                  disabled={settingsBusy}
                >
                  {editingTemplateId ? 'Update template' : 'Save template'}
                </button>
                {editingTemplateId ? (
                  <button
                    type="button"
                    className="mx-btn mx-btn-ghost mx-btn-tiny"
                    onClick={cancelEditTemplate}
                    disabled={settingsBusy}
                  >
                    Cancel edit
                  </button>
                ) : null}
              </div>

              <div className="mx-settings-section">
                <h3>Filters</h3>
                <p className="mx-meta-line">
                  Auto-sort rules for newly synced INBOX mail (first match wins): match sender and/or
                  subject text, then move to a folder/Trash or mark read/star.
                </p>
                {filtersList.length === 0 ? (
                  <p className="mx-meta-line">No filters yet.</p>
                ) : (
                  <ul className="mx-settings-list">
                    {filtersList.map((filter) => (
                      <li key={filter.id}>
                        <div>
                          <strong>{filter.name}</strong>
                          <small>
                            {[
                              filter.fromContains && `from contains “${filter.fromContains}”`,
                              filter.subjectContains && `subject contains “${filter.subjectContains}”`,
                            ]
                              .filter(Boolean)
                              .join(' · ') || 'No criteria'}
                            {' → '}
                            {[
                              filter.actionTrash
                                ? 'move to Trash'
                                : filter.actionMoveToPath && `move to ${filter.actionMoveToPath}`,
                              filter.actionMarkRead && 'mark read',
                              filter.actionStar && 'star',
                            ]
                              .filter(Boolean)
                              .join(', ')}
                            {filter.enabled ? '' : ' · disabled'}
                          </small>
                        </div>
                        <span className="mx-settings-row-actions">
                          <button
                            type="button"
                            className="mx-btn mx-btn-ghost mx-btn-tiny"
                            onClick={() => void toggleFilter(filter.id, !filter.enabled)}
                            disabled={filterBusy}
                          >
                            {filter.enabled ? 'Pause' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            className="mx-btn mx-btn-ghost mx-btn-tiny"
                            onClick={() => void removeFilter(filter.id)}
                            disabled={filterBusy}
                          >
                            Delete
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mx-filter-grid">
                  <input
                    className="mx-input"
                    placeholder="Filter name (optional)"
                    value={filterName}
                    onChange={(event) => setFilterName(event.target.value)}
                    disabled={filterBusy}
                  />
                  <input
                    className="mx-input"
                    placeholder="From contains"
                    value={filterFrom}
                    onChange={(event) => setFilterFrom(event.target.value)}
                    disabled={filterBusy}
                  />
                  <input
                    className="mx-input"
                    placeholder="Subject contains"
                    value={filterSubject}
                    onChange={(event) => setFilterSubject(event.target.value)}
                    disabled={filterBusy}
                  />
                  <select
                    className="mx-input"
                    aria-label="Filter move folder"
                    value={filterMoveTo}
                    onChange={(event) => setFilterMoveTo(event.target.value)}
                    disabled={filterBusy || filterTrash}
                  >
                    <option value="">Keep in INBOX</option>
                    {folders
                      .filter((folder) => !['trash', 'drafts', 'snooze'].includes(folder.role))
                      .map((folder) => (
                        <option key={folder.id} value={folder.path}>
                          Move to {folder.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="mx-filter-checks">
                  <label className="mx-check">
                    <input
                      type="checkbox"
                      checked={filterTrash}
                      onChange={(event) => setFilterTrash(event.target.checked)}
                      disabled={filterBusy}
                    />
                    <span>Move to Trash</span>
                  </label>
                  <label className="mx-check">
                    <input
                      type="checkbox"
                      checked={filterMarkRead}
                      onChange={(event) => setFilterMarkRead(event.target.checked)}
                      disabled={filterBusy}
                    />
                    <span>Mark read</span>
                  </label>
                  <label className="mx-check">
                    <input
                      type="checkbox"
                      checked={filterStar}
                      onChange={(event) => setFilterStar(event.target.checked)}
                      disabled={filterBusy}
                    />
                    <span>Star</span>
                  </label>
                  <button
                    type="button"
                    className="mx-btn mx-btn-ghost mx-btn-tiny"
                    onClick={() => void saveFilter()}
                    disabled={filterBusy}
                  >
                    {filterBusy ? 'Saving…' : 'Save filter'}
                  </button>
                </div>
              </div>

              <div className="mx-settings-section">
                <h3>Scheduled sends</h3>
                {scheduledSendsList.length === 0 ? (
                  <p className="mx-meta-line">No queued or failed scheduled sends.</p>
                ) : (
                  <ul className="mx-settings-list">
                    {scheduledSendsList.map((send) => (
                      <li key={send.id}>
                        <div>
                          <strong>{send.subject || '(no subject)'}</strong>
                          <small>
                            To {send.recipients.join(', ')} ·{' '}
                            {formatShortDate(Date.parse(send.scheduledFor))}{' '}
                            {new Date(send.scheduledFor).toLocaleTimeString(undefined, {
                              hour: 'numeric',
                              minute: '2-digit',
                            })}{' '}
                            · {send.status}
                            {send.lastError ? ` · ${send.lastError}` : ''}
                          </small>
                        </div>
                        <span className="mx-settings-row-actions">
                          {send.status === 'pending' ? (
                            <button
                              type="button"
                              className="mx-btn mx-btn-ghost mx-btn-tiny"
                              onClick={() => void cancelScheduled(send.id)}
                              disabled={settingsBusy}
                            >
                              Cancel
                            </button>
                          ) : send.status === 'failed' ? (
                            <button
                              type="button"
                              className="mx-btn mx-btn-ghost mx-btn-tiny"
                              onClick={() => void retryScheduled(send.id)}
                              disabled={settingsBusy}
                            >
                              Retry
                            </button>
                          ) : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="mx-settings-section">
                <h3>Security</h3>
                <p className="mx-meta-line">
                  Two-factor authentication uses an authenticator app (TOTP). Passkeys sign in with
                  this device&apos;s biometrics/PIN and skip the password.
                </p>
                <div className="mx-security-block">
                  <strong>Authenticator app (2FA)</strong>
                  {mfaStatus.totpEnabled ? (
                    <>
                      <p className="mx-meta-line">
                        Enabled · {mfaStatus.recoveryCodesRemaining} recovery code
                        {mfaStatus.recoveryCodesRemaining === 1 ? '' : 's'} remaining.
                      </p>
                      <div className="mx-filter-checks">
                        <input
                          className="mx-input"
                          placeholder="Current 6-digit code"
                          value={totpCode}
                          onChange={(event) => setTotpCode(event.target.value)}
                          disabled={mfaBusy}
                          aria-label="Current 2FA code"
                        />
                        <button
                          type="button"
                          className="mx-btn mx-btn-ghost mx-btn-tiny"
                          onClick={() => void disableTotp()}
                          disabled={mfaBusy || !totpCode.trim()}
                        >
                          {mfaBusy ? 'Working…' : 'Disable 2FA'}
                        </button>
                      </div>
                    </>
                  ) : totpSetup ? (
                    <>
                      <p className="mx-meta-line">
                        Add this secret to your authenticator app, then enter its 6-digit code:
                        <br />
                        <code className="mx-secret-code">{totpSetup.secret}</code>
                        <br />
                        <small>{totpSetup.otpauthUri}</small>
                      </p>
                      <div className="mx-filter-checks">
                        <input
                          className="mx-input"
                          placeholder="6-digit code"
                          value={totpCode}
                          onChange={(event) => setTotpCode(event.target.value)}
                          disabled={mfaBusy}
                          aria-label="New 2FA code"
                        />
                        <button
                          type="button"
                          className="mx-btn mx-btn-ghost mx-btn-tiny"
                          onClick={() => void enableTotp()}
                          disabled={mfaBusy || !totpCode.trim()}
                        >
                          {mfaBusy ? 'Verifying…' : 'Enable 2FA'}
                        </button>
                      </div>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="mx-btn mx-btn-ghost mx-btn-tiny"
                      onClick={() => void beginTotpSetup()}
                      disabled={mfaBusy}
                    >
                      Set up 2FA
                    </button>
                  )}
                  {totpRecoveryCodes ? (
                    <div className="mx-recovery-codes">
                      <strong>Save these recovery codes now — shown once:</strong>
                      <ul>
                        {totpRecoveryCodes.map((code) => (
                          <li key={code}>
                            <code>{code}</code>
                          </li>
                        ))}
                      </ul>
                      <button
                        type="button"
                        className="mx-btn mx-btn-ghost mx-btn-tiny"
                        onClick={() => {
                          void navigator.clipboard?.writeText(totpRecoveryCodes.join('\n'))
                          setMfaNotice('Recovery codes copied.')
                        }}
                      >
                        Copy codes
                      </button>
                    </div>
                  ) : null}
                </div>
                <div className="mx-security-block">
                  <strong>Passkeys</strong>
                  {mfaStatus.passkeys.length === 0 ? (
                    <p className="mx-meta-line">No passkeys registered.</p>
                  ) : (
                    <ul className="mx-settings-list">
                      {mfaStatus.passkeys.map((passkey) => (
                        <li key={passkey.id}>
                          <div>
                            <strong>{passkey.name}</strong>
                            <small>
                              Added {formatShortDate(Date.parse(passkey.createdAt))}
                              {passkey.lastUsedAt
                                ? ` · last used ${formatRelative(passkey.lastUsedAt)}`
                                : ' · never used'}
                            </small>
                          </div>
                          <button
                            type="button"
                            className="mx-btn mx-btn-ghost mx-btn-tiny"
                            onClick={() => void removePasskey(passkey.id)}
                            disabled={mfaBusy}
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="mx-filter-checks">
                    <input
                      className="mx-input"
                      placeholder="Passkey name (e.g. MacBook Touch ID)"
                      value={passkeyName}
                      onChange={(event) => setPasskeyName(event.target.value)}
                      disabled={mfaBusy}
                    />
                    <button
                      type="button"
                      className="mx-btn mx-btn-ghost mx-btn-tiny"
                      onClick={() => void addPasskey()}
                      disabled={mfaBusy}
                    >
                      {mfaBusy ? 'Waiting…' : 'Add passkey'}
                    </button>
                  </div>
                </div>
                {mfaNotice ? (
                  <p className="mx-notify-note" role="status">
                    {mfaNotice}
                  </p>
                ) : null}
              </div>

              <div className="mx-settings-section">
                <h3>API tokens</h3>
                <p className="mx-meta-line">
                  Bearer tokens for scripts and CLI access (<code>Authorization: Bearer …</code>).
                  Full-access tokens inherit your mailbox write access; prefer read-only + an expiry
                  for scripts. Revoke any you no longer need.
                </p>
                {apiTokensList.filter((token) => !token.revokedAt).length === 0 ? (
                  <p className="mx-meta-line">No active API tokens.</p>
                ) : (
                  <ul className="mx-settings-list">
                    {apiTokensList
                      .filter((token) => !token.revokedAt)
                      .map((token: ApiTokenDto) => (
                        <li key={token.id}>
                          <div>
                            <strong>{token.name}</strong>
                            <small>
                              {token.prefix}… · {token.scope === 'read_only' ? 'read-only' : 'full access'} ·
                              created {formatRelative(token.createdAt)}
                              {token.expiresAt ? ` · expires ${formatShortDate(Date.parse(token.expiresAt))}` : ' · no expiry'}
                              {token.lastUsedAt ? ` · used ${formatRelative(token.lastUsedAt)}` : ' · never used'}
                            </small>
                          </div>
                          <button
                            type="button"
                            className="mx-btn mx-btn-ghost mx-btn-tiny"
                            onClick={() => void revokeApiToken(token.id)}
                            disabled={settingsBusy}
                          >
                            Revoke
                          </button>
                        </li>
                      ))}
                  </ul>
                )}
                <div className="mx-token-create">
                  <input
                    className="mx-input"
                    placeholder="Token name (e.g. scripts)"
                    value={newTokenName}
                    onChange={(event) => setNewTokenName(event.target.value)}
                    disabled={settingsBusy}
                    maxLength={80}
                  />
                  <select
                    className="mx-input"
                    aria-label="Token scope"
                    value={newTokenScope}
                    onChange={(event) => setNewTokenScope(event.target.value as 'full' | 'read_only')}
                    disabled={settingsBusy}
                  >
                    <option value="full">Full access</option>
                    <option value="read_only">Read-only</option>
                  </select>
                  <select
                    className="mx-input"
                    aria-label="Token expiry"
                    value={newTokenExpiry}
                    onChange={(event) => setNewTokenExpiry(event.target.value)}
                    disabled={settingsBusy}
                  >
                    <option value="">No expiry</option>
                    <option value="30">30 days</option>
                    <option value="90">90 days</option>
                    <option value="365">1 year</option>
                  </select>
                  <button
                    type="button"
                    className="mx-btn mx-btn-ghost mx-btn-tiny"
                    onClick={() => void createApiToken()}
                    disabled={settingsBusy}
                  >
                    Create token
                  </button>
                </div>
                {newPlainToken ? (
                  <div className="mx-token-reveal">
                    <code>{newPlainToken}</code>
                    <button
                      type="button"
                      className="mx-btn mx-btn-ghost mx-btn-tiny"
                      onClick={() => {
                        void navigator.clipboard?.writeText(newPlainToken)
                        setSettingsNotice('Token copied to clipboard.')
                      }}
                    >
                      Copy
                    </button>
                  </div>
                ) : null}
              </div>

              <div className="mx-settings-section">
                <h3>Signed-in sessions</h3>
                <p className="mx-meta-line">
                  Browsers and Android devices with an active MailX session. Revoke any you do not
                  recognize; the current session signs out from the Log out button.
                </p>
                {sessionsList.length === 0 ? (
                  <p className="mx-meta-line">No active sessions.</p>
                ) : (
                  <ul className="mx-settings-list">
                    {sessionsList.map((session: SessionDto) => (
                      <li key={session.id}>
                        <div>
                          <strong>
                            {session.kind === 'device'
                              ? (session.deviceName ?? 'Android device')
                              : 'Browser session'}
                            {session.current ? ' · current' : ''}
                          </strong>
                          <small>
                            Last used {formatRelative(session.lastUsedAt)} · expires{' '}
                            {formatShortDate(Date.parse(session.expiresAt))}
                          </small>
                        </div>
                        {session.current ? null : (
                          <button
                            type="button"
                            className="mx-btn mx-btn-ghost mx-btn-tiny"
                            onClick={() => void revokeSession(session.id)}
                            disabled={settingsBusy}
                          >
                            Sign out
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {sessionsList.some((session) => !session.current) ? (
                  <div className="mx-settings-row-actions">
                    <button
                      type="button"
                      className="mx-btn mx-btn-ghost mx-btn-tiny"
                      onClick={() => void revokeOtherSessions()}
                      disabled={settingsBusy}
                    >
                      Sign out all other sessions
                    </button>
                  </div>
                ) : null}
              </div>

              <div className="mx-settings-section">
                <h3>Data</h3>
                <p className="mx-meta-line">
                  Export includes settings and templates only — never mailbox passwords, sessions or
                  API tokens.
                </p>
                <div className="mx-settings-row-actions">
                  <button
                    type="button"
                    className="mx-btn mx-btn-ghost mx-btn-tiny"
                    onClick={() => void exportData()}
                    disabled={settingsBusy}
                  >
                    Export JSON
                  </button>
                  <label className="mx-btn mx-btn-ghost mx-btn-tiny mx-file-btn">
                    Import JSON
                    <input
                      type="file"
                      accept="application/json,.json"
                      disabled={settingsBusy}
                      onChange={(event) => {
                        const file = event.target.files?.[0]
                        event.target.value = ''
                        if (file) void importDataFile(file)
                      }}
                    />
                  </label>
                  <label className="mx-btn mx-btn-ghost mx-btn-tiny mx-file-btn">
                    {mailImportBusy ? 'Importing…' : 'Import mail (.mbox/.eml)'}
                    <input
                      type="file"
                      accept=".mbox,.eml,message/rfc822"
                      disabled={mailImportBusy}
                      onChange={(event) => {
                        const file = event.target.files?.[0]
                        event.target.value = ''
                        if (file) void importMailFile(file)
                      }}
                    />
                  </label>
                </div>
                <p className="mx-meta-line">
                  Mail archives are appended to INBOX on Zoho and indexed on the next sync (up to
                  500 messages / 10 MB per file).
                </p>
              </div>

              <p className="mx-meta-line">
                Keyboard: j/k move · Enter open · c compose · r reply · e archive · / search · Esc back.
              </p>
              {settingsNotice ? (
                <p className="mx-notify-note" role="status">
                  {settingsNotice}
                </p>
              ) : null}
              <div className="mx-composer-actions">
                <button
                  type="button"
                  className="mx-btn mx-btn-ghost"
                  onClick={() => setShowSettings(false)}
                  disabled={settingsBusy}
                >
                  Close
                </button>
                <button type="submit" className="mx-btn mx-btn-primary" disabled={settingsBusy}>
                  {settingsBusy ? 'Saving…' : 'Save settings'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {showAddAccount ? (
        <AddAccountModal
          onClose={() => setShowAddAccount(false)}
          onConnected={async (connected) => {
            setShowAddAccount(false)
            await onAccountConnected(connected)
          }}
        />
      ) : null}
    </div>
  )
}

function AddAccountModal({
  onClose,
  onConnected,
}: {
  onClose: () => void
  onConnected: (account: MailAccount) => Promise<void>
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
    if (!cleanEmail || !cleanEmail.includes('@')) {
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
      const result = await apiConnectAccount({ email: cleanEmail, password })
      await onConnected(result.account)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not connect the account.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-modal-backdrop" role="presentation" onMouseDown={onClose}>
      <div
        className="mx-settings-card"
        role="dialog"
        aria-modal="true"
        aria-label="Add Zoho account"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="mx-composer-head">
          <strong>Add Zoho account</strong>
          <button
            type="button"
            className="mx-composer-close"
            aria-label="Close add account"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <form className="mx-form mx-settings-form" onSubmit={submit} noValidate>
          <p className="mx-notify-note">
            Connect another Zoho mailbox to this MailX login. The app password is verified once and
            stored only on your MailX server; switch accounts from the sidebar.
          </p>
          <label className="mx-field">
            <span>Zoho email</span>
            <input
              className="mx-input"
              type="email"
              autoComplete="username"
              placeholder="you@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={busy}
              required
            />
          </label>
          <label className="mx-field">
            <span>Zoho app-specific password</span>
            <div className="mx-password">
              <input
                className="mx-input"
                type={showPassword ? 'text' : 'password'}
                autoComplete="off"
                placeholder="From Zoho Account → Security → App Passwords"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={busy}
                required
              />
              <button
                type="button"
                className="mx-eye"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((value) => !value)}
                disabled={busy}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </label>
          {error ? (
            <p className="mx-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="mx-composer-actions">
            <button type="button" className="mx-btn mx-btn-ghost" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="mx-btn mx-btn-primary" disabled={busy}>
              {busy ? 'Connecting…' : 'Connect account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function ComposerOverlay({
  accountId,
  initial,
  signature,
  onClose,
  onSendResult,
  onDraftSaved,
}: {
  accountId: string
  initial: ComposerDraft
  signature: string
  onClose: () => void
  onSendResult: (result: SendMessageResult, subject: string) => Promise<void>
  onDraftSaved: () => Promise<void>
}) {
  const [to, setTo] = useState(initial.to)
  const [cc, setCc] = useState(initial.cc)
  const [subject, setSubject] = useState(initial.subject)
  const [text, setText] = useState(initial.text)
  const [richMode, setRichMode] = useState(false)
  const [htmlBody, setHtmlBody] = useState('')
  const [scheduleAt, setScheduleAt] = useState('')
  const editorRef = useRef<HTMLDivElement | null>(null)
  const [busy, setBusy] = useState(false)
  const [savingDraft, setSavingDraft] = useState(false)
  const [draftId, setDraftId] = useState<string | null>(initial.draftMessageId ?? null)
  const [error, setError] = useState<string | null>(null)
  const [attachments, setAttachments] = useState<UploadAttachmentDto[]>([])
  const [inlineCids, setInlineCids] = useState<Record<string, string>>({})
  const [attachmentBusy, setAttachmentBusy] = useState(false)
  const [activeAddressField, setActiveAddressField] = useState<'to' | 'cc' | null>(null)
  const [contactQuery, setContactQuery] = useState('')
  const templatesQuery = useQuery({
    queryKey: ['templates'],
    queryFn: apiTemplates,
    enabled: !busy,
  })
  const composerTemplates = templatesQuery.data?.templates ?? []
  const contactsQuery = useQuery({
    queryKey: ['contacts', contactQuery],
    queryFn: () => apiContacts(contactQuery, 6),
    enabled: contactQuery.trim().length >= 1,
    staleTime: 30_000,
  })
  const contactSuggestions = contactQuery.trim()
    ? (contactsQuery.data?.contacts ?? [])
    : []

  function updateAddressField(field: 'to' | 'cc', value: string) {
    if (field === 'to') setTo(value)
    else setCc(value)
    setActiveAddressField(field)
    const lastPart = value.split(',').pop()?.trim() ?? ''
    setContactQuery(lastPart.length >= 1 ? lastPart : '')
  }

  function chooseContact(field: 'to' | 'cc', contact: ContactSuggestion) {
    const current = field === 'to' ? to : cc
    const parts = current.split(',')
    parts[parts.length - 1] = contact.name
      ? `${contact.name} <${contact.email}>`
      : contact.email
    const next = parts.join(', ')
    if (field === 'to') setTo(next)
    else setCc(next)
    setContactQuery('')
    setActiveAddressField(null)
    void apiRecordContactUse(contact.email).catch(() => {
      // Usage tracking is best-effort and must never block composing.
    })
  }

  async function attachFiles(fileList: FileList | null) {
    if (!fileList?.length) return
    const files = Array.from(fileList)
    if (attachments.length + files.length > 5) {
      setError('You can attach up to 5 files.')
      return
    }
    for (const file of files) {
      if (file.size > 10 * 1024 * 1024) {
        setError(`${file.name} is larger than 10 MB.`)
        return
      }
    }
    setAttachmentBusy(true)
    setError(null)
    try {
      const uploaded: UploadAttachmentDto[] = []
      for (const file of files) {
        uploaded.push(await apiUploadAttachment(file))
      }
      setAttachments((prev) => [...prev, ...uploaded])
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not upload the attachment.')
    } finally {
      setAttachmentBusy(false)
    }
  }

  const outgoingAttachmentInputs = attachments.length
    ? attachments.map((attachment) => ({
        uploadId: attachment.id,
        contentId: inlineCids[attachment.id] || undefined,
      }))
    : undefined

  async function attachInlineImage(fileList: FileList | null) {
    const file = fileList?.[0]
    if (!file) return
    if (attachments.length >= 5) {
      setError('You can attach up to 5 files.')
      return
    }
    if (!file.type.startsWith('image/')) {
      setError('Inline images must be image files.')
      return
    }
    if (file.size > 10 * 1024 * 1024) {
      setError(`${file.name} is larger than 10 MB.`)
      return
    }
    setAttachmentBusy(true)
    setError(null)
    try {
      const uploaded = await apiUploadAttachment(file)
      const cid = `img-${uploaded.id.slice(-10)}-${Date.now().toString(36)}`
      setAttachments((prev) => [...prev, uploaded])
      setInlineCids((prev) => ({ ...prev, [uploaded.id]: cid }))
      setRichMode(true)
      const escapedName = uploaded.filename.replace(/"/g, '')
      setHtmlBody((prev) => {
        const base = prev.trim()
          ? prev
          : text.trim()
            ? text
                .split('\n')
                .map((line) => `<div>${escapeHtmlText(line)}</div>`)
                .join('')
            : ''
        return `${base}<p><img src="cid:${cid}" alt="${escapedName}"></p>`
      })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not upload the image.')
    } finally {
      setAttachmentBusy(false)
    }
  }

  function toggleRichMode() {
    if (!richMode) {
      const source =
        htmlBody.trim() ||
        text
          .split('\n')
          .map((line) => `<div>${escapeHtmlText(line) || '<br>'}</div>`)
          .join('')
      setHtmlBody(source)
      setRichMode(true)
    } else {
      const plain = editorRef.current?.innerText ?? text
      setText(plain)
      setRichMode(false)
    }
  }

  function formatRich(command: string, value?: string) {
    editorRef.current?.focus()
    document.execCommand(command, false, value)
    setHtmlBody(editorRef.current?.innerHTML ?? htmlBody)
    setText(editorRef.current?.innerText ?? text)
  }

  async function closeWithAutoSave() {
    if (busy || savingDraft || attachmentBusy) return
    const sig = signature.trim()
    const meaningfulText = !initial.draftMessageId && text.trim() === sig ? '' : text.trim()
    const hasContent = Boolean(
      to.trim() ||
        cc.trim() ||
        subject.trim() ||
        meaningfulText ||
        htmlBody.trim() ||
        attachments.length,
    )
    const changed =
      to !== initial.to ||
      cc !== initial.cc ||
      subject !== initial.subject ||
      text !== initial.text ||
      attachments.length > 0
    if (!hasContent || (initial.draftMessageId && !changed)) {
      setError(null)
      onClose()
      return
    }
    setSavingDraft(true)
    setError(null)
    try {
      const result = await apiSaveDraft({
        accountId,
        messageId: draftId ?? initial.draftMessageId ?? undefined,
        to: to.trim() || undefined,
        cc: cc.trim() || undefined,
        subject,
        text,
        attachments: outgoingAttachmentInputs,
      })
      setDraftId(result.messageId)
      await onDraftSaved()
      onClose()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the draft.')
      setSavingDraft(false)
    }
  }

  async function deleteDraft() {
    if (!draftId || busy || savingDraft) return
    setSavingDraft(true)
    setError(null)
    try {
      await apiDeleteDraft(accountId, draftId)
      await onDraftSaved()
      onClose()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete the draft.')
    } finally {
      setSavingDraft(false)
    }
  }

  async function sendMessage(scheduledAt?: string) {
    if (busy || attachmentBusy) return
    if (!to.trim()) {
      setError('Add at least one recipient.')
      return
    }
    const richHtml = richMode ? editorRef.current?.innerHTML ?? htmlBody : ''
    const plainFallback =
      richMode ? (editorRef.current?.innerText ?? text) : text
    setBusy(true)
    setError(null)
    try {
      const result = await apiSendMessage({
        accountId,
        to: to.trim(),
        cc: cc.trim() || undefined,
        subject,
        text: plainFallback,
        html: richMode && richHtml.trim() ? richHtml : undefined,
        attachments: outgoingAttachmentInputs,
        inReplyTo: initial.inReplyTo || undefined,
        draftMessageId: draftId || undefined,
        ...(scheduledAt
          ? { scheduledAt }
          : { undoSeconds: 5 }),
      })
      await onSendResult(result, subject)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send the message.')
    } finally {
      setBusy(false)
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    await sendMessage()
  }

  return (
    <div className="mx-modal-backdrop" role="presentation" onMouseDown={closeWithAutoSave}>
      <div
        className="mx-composer"
        role="dialog"
        aria-modal="true"
        aria-label={initial.title}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="mx-composer-head">
          <strong>{initial.title}</strong>
          <button
            type="button"
            className="mx-composer-close"
            aria-label="Close composer"
            onClick={closeWithAutoSave}
            disabled={busy || savingDraft}
          >
            ×
          </button>
        </div>
        <form
          className="mx-form mx-composer-form"
          onSubmit={submit}
          noValidate
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              void closeWithAutoSave()
            } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault()
              event.currentTarget.requestSubmit()
            }
          }}
        >
          {composerTemplates.length > 0 ? (
            <div className="mx-composer-template-row">
              <select
                className="mx-input mx-template-select"
                value=""
                aria-label="Insert template"
                onChange={(event) => {
                  const template = composerTemplates.find((item) => item.id === event.target.value)
                  event.target.value = ''
                  if (!template) return
                  if (template.subject) setSubject(template.subject)
                  const sigTrim = signature.trim()
                  const base = text.trim() === '' || text.trim() === sigTrim ? '' : text.trimEnd()
                  const nextBody = sigTrim
                    ? `${template.body}${template.body.endsWith('\n') ? '' : '\n\n'}${sigTrim}`
                    : template.body
                  setText(base ? `${base}\n\n${template.body}` : nextBody)
                }}
              >
                <option value="">Insert template…</option>
                {composerTemplates.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <div className="mx-field mx-contact-field">
            <label htmlFor="mx-compose-to">To</label>
            <div className="mx-contact-wrap">
              <input
                id="mx-compose-to"
                className="mx-input"
                name="to"
                type="text"
                autoComplete="off"
                placeholder="name@example.com, other@example.com"
                value={to}
                onChange={(event) => updateAddressField('to', event.target.value)}
                onFocus={() => setActiveAddressField('to')}
                onBlur={() => setActiveAddressField(null)}
                disabled={busy}
                autoFocus
                required
              />
              {activeAddressField === 'to' && contactSuggestions.length > 0 ? (
                <div className="mx-contact-suggestions" role="listbox" aria-label="Contact suggestions">
                  {contactSuggestions.map((contact) => (
                    <button
                      key={contact.email}
                      type="button"
                      className="mx-contact-suggestion"
                      role="option"
                      aria-selected="false"
                      onMouseDown={(event) => {
                        event.preventDefault()
                        chooseContact('to', contact)
                      }}
                    >
                      <strong>{contact.name || contact.email}</strong>
                      {contact.name ? <small>{contact.email}</small> : null}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
          <div className="mx-field mx-contact-field">
            <label htmlFor="mx-compose-cc">Cc</label>
            <div className="mx-contact-wrap">
              <input
                id="mx-compose-cc"
                className="mx-input"
                name="cc"
                type="text"
                autoComplete="off"
                placeholder="Optional"
                value={cc}
                onChange={(event) => updateAddressField('cc', event.target.value)}
                onFocus={() => setActiveAddressField('cc')}
                onBlur={() => setActiveAddressField(null)}
                disabled={busy}
              />
              {activeAddressField === 'cc' && contactSuggestions.length > 0 ? (
                <div className="mx-contact-suggestions" role="listbox" aria-label="Contact suggestions">
                  {contactSuggestions.map((contact) => (
                    <button
                      key={contact.email}
                      type="button"
                      className="mx-contact-suggestion"
                      role="option"
                      aria-selected="false"
                      onMouseDown={(event) => {
                        event.preventDefault()
                        chooseContact('cc', contact)
                      }}
                    >
                      <strong>{contact.name || contact.email}</strong>
                      {contact.name ? <small>{contact.email}</small> : null}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
          <label className="mx-field">
            <span>Subject</span>
            <input
              className="mx-input"
              name="subject"
              type="text"
              placeholder="Subject"
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              disabled={busy}
            />
          </label>
          <div className="mx-field">
            <span className="mx-rich-head">
              Message
              <button type="button" className="mx-link mx-rich-toggle" onClick={toggleRichMode}>
                {richMode ? 'Plain text' : 'Rich text'}
              </button>
            </span>
            {richMode ? (
              <>
                <div className="mx-rich-toolbar" role="toolbar" aria-label="Formatting">
                  <button type="button" onClick={() => formatRich('bold')} aria-label="Bold">
                    <b>B</b>
                  </button>
                  <button type="button" onClick={() => formatRich('italic')} aria-label="Italic">
                    <i>I</i>
                  </button>
                  <button type="button" onClick={() => formatRich('underline')} aria-label="Underline">
                    <u>U</u>
                  </button>
                  <button type="button" onClick={() => formatRich('insertUnorderedList')}>
                    • List
                  </button>
                  <button type="button" onClick={() => formatRich('insertOrderedList')}>
                    1. List
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const url = window.prompt('Link URL (https://…)')
                      if (url) formatRich('createLink', url)
                    }}
                  >
                    Link
                  </button>
                  {attachments.length < 5 ? (
                    <label className="mx-attach-label mx-inline-img-btn">
                      {attachmentBusy ? 'Uploading…' : '🖼 Inline image'}
                      <input
                        type="file"
                        accept="image/*"
                        className="mx-visually-hidden"
                        disabled={busy || savingDraft || attachmentBusy}
                        onChange={(event) => {
                          const files = event.currentTarget.files
                          void attachInlineImage(files)
                          event.currentTarget.value = ''
                        }}
                      />
                    </label>
                  ) : null}
                </div>
                <div
                  ref={editorRef}
                  className="mx-input mx-composer-text mx-rich-editor"
                  contentEditable={!busy}
                  suppressContentEditableWarning
                  role="textbox"
                  aria-multiline="true"
                  aria-label="Message"
                  dangerouslySetInnerHTML={{ __html: htmlBody }}
                  onInput={(event) => {
                    setHtmlBody(event.currentTarget.innerHTML)
                    setText(event.currentTarget.innerText)
                  }}
                />
              </>
            ) : (
              <textarea
                className="mx-input mx-composer-text"
                name="text"
                rows={10}
                placeholder="Write your message…"
                value={text}
                onChange={(event) => setText(event.target.value)}
                disabled={busy}
              />
            )}
          </div>
          <div className="mx-composer-attachments">
            {attachments.map((attachment) => (
              <span key={attachment.id} className="mx-attach-chip">
                📎 {attachment.filename}
                {inlineCids[attachment.id] ? <small>inline</small> : null}
                <small>{formatBytes(attachment.sizeBytes)}</small>
                <button
                  type="button"
                  aria-label={`Remove ${attachment.filename}`}
                  onClick={() => {
                    setAttachments((prev) => prev.filter((item) => item.id !== attachment.id))
                    setInlineCids((prev) => {
                      const next = { ...prev }
                      delete next[attachment.id]
                      return next
                    })
                    if (inlineCids[attachment.id]) {
                      setHtmlBody((prev) =>
                        prev.replace(
                          new RegExp(`<img[^>]*src="cid:${inlineCids[attachment.id]}"[^>]*>`, 'g'),
                          '',
                        ),
                      )
                    }
                  }}
                  disabled={busy || savingDraft || attachmentBusy}
                >
                  ×
                </button>
              </span>
            ))}
            {attachments.length < 5 ? (
              <label className="mx-attach-label">
                {attachmentBusy ? 'Uploading…' : '📎 Attach files'}
                <input
                  type="file"
                  multiple
                  className="mx-visually-hidden"
                  onChange={(event) => {
                    const files = event.currentTarget.files
                    void attachFiles(files)
                    event.currentTarget.value = ''
                  }}
                  disabled={busy || savingDraft || attachmentBusy}
                />
              </label>
            ) : null}
            <span className="mx-attach-hint">Up to 5 files, 10 MB each / 20 MB total</span>
          </div>
          {error ? (
            <p className="mx-error" role="alert">
              {error}
            </p>
          ) : null}
          <p className="mx-composer-autosave-hint">
            Closing saves this draft to Zoho Drafts (plain-text body). Sends wait 5 seconds so you can
            Undo.
          </p>
          <div className="mx-composer-schedule">
            <label>
              <span>Schedule for</span>
              <input
                type="datetime-local"
                className="mx-input mx-snooze-at"
                aria-label="Schedule send time"
                value={scheduleAt}
                onChange={(event) => setScheduleAt(event.target.value)}
                disabled={busy || savingDraft || attachmentBusy}
              />
            </label>
            <button
              type="button"
              className="mx-btn mx-btn-ghost"
              onClick={() =>
                void sendMessage(new Date(scheduleAt).toISOString())
              }
              disabled={busy || savingDraft || attachmentBusy || !scheduleAt}
            >
              Schedule send
            </button>
          </div>
          <div className="mx-composer-actions">
            {draftId && initial.draftMessageId ? (
              <button
                type="button"
                className="mx-btn mx-btn-ghost"
                onClick={deleteDraft}
                disabled={busy || savingDraft || attachmentBusy}
              >
                Delete draft
              </button>
            ) : null}
            <button
              type="button"
              className="mx-btn mx-btn-ghost"
              onClick={closeWithAutoSave}
              disabled={busy || savingDraft || attachmentBusy}
            >
              {savingDraft ? 'Saving draft…' : 'Close'}
            </button>
            <button
              type="submit"
              className="mx-btn mx-btn-primary"
              disabled={busy || savingDraft || attachmentBusy}
            >
              {busy ? 'Sending…' : attachmentBusy ? 'Uploading…' : 'Send'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
