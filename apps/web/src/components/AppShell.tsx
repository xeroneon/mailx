import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import type { MeData } from '@mailx/contract'
import { apiLogout } from '~/lib/api'
import { initialsFromName } from '~/lib/format'

type FolderPreview = { name: string; role: string; glyph: string }

// The Zoho mailbox routes bulk mail into server-side folders (Notification,
// Newsletter, Spam…) beside INBOX; the sidebar lists them all (docs/PLAN.md).
const ZOHO_FOLDERS: FolderPreview[] = [
  { name: 'Inbox', role: 'inbox', glyph: 'M3 6h18v12H3z M3 7l9 6 9-6' },
  { name: 'Notification', role: 'notification', glyph: 'M12 4a5 5 0 0 1 5 5v4l2 3H5l2-3V9a5 5 0 0 1 5-5z' },
  { name: 'Newsletter', role: 'newsletter', glyph: 'M4 5h16v14H4z M8 9h8 M8 13h5' },
  { name: 'Sent', role: 'sent', glyph: 'M4 12l16-8-6 16-3-6-7-2z' },
  { name: 'Drafts', role: 'drafts', glyph: 'M5 5h14v14H5z M9 12h6' },
  { name: 'Snoozed', role: 'snooze', glyph: 'M12 7v5l3 2 M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z' },
  { name: 'Archive', role: 'archive', glyph: 'M4 6h16v4H4z M6 10h12v8H6z M10 13h4' },
  { name: 'Spam', role: 'spam', glyph: 'M12 4l8 14H4z M12 10v4 M12 16v.5' },
  { name: 'Templates', role: 'templates', glyph: 'M5 4h14v16H5z M9 8h6 M9 12h6 M9 16h3' },
  { name: 'Trash', role: 'trash', glyph: 'M5 7h14 M10 7V5h4v2 M7 7l1 13h8l1-13' },
]

export function AppShell({ user }: { user: MeData['user'] }) {
  const queryClient = useQueryClient()
  const [signingOut, setSigningOut] = useState(false)

  async function signOut() {
    if (signingOut) return
    setSigningOut(true)
    try {
      await apiLogout()
    } catch {
      // Even if the call failed, drop the local session view.
    }
    await queryClient.invalidateQueries({ queryKey: ['me'] })
    setSigningOut(false)
  }

  return (
    <div className="mx-shell">
      <aside className="mx-sidebar" aria-label="Mailbox">
        <div className="mx-brand">
          <img src="/favicon.svg" alt="" width={28} height={28} />
          <span>MailX</span>
        </div>

        <div className="mx-account">
          <span className="mx-avatar" aria-hidden="true">
            {initialsFromName(user.displayName)}
          </span>
          <div className="mx-account-meta">
            <strong>{user.displayName}</strong>
            <span>{user.email}</span>
          </div>
        </div>

        <nav className="mx-folders" aria-label="Folders">
          <p className="mx-folders-label">Zoho Mail</p>
          {ZOHO_FOLDERS.map((folder) => (
            <div
              key={folder.role}
              className={`mx-folder${folder.role === 'inbox' ? ' is-active' : ''}`}
              aria-disabled="true"
              title="Folder sync arrives in M1"
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                <path
                  d={folder.glyph}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>{folder.name}</span>
              <em>—</em>
            </div>
          ))}
        </nav>

        <div className="mx-sidebar-footer">
          <button className="mx-btn mx-btn-ghost" type="button" onClick={signOut} disabled={signingOut}>
            {signingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </aside>

      <div className="mx-main">
        <header className="mx-topbar">
          <h1>Inbox</h1>
          <span className="mx-pill">M0 · foundations</span>
        </header>

        <section className="mx-empty">
          <div className="mx-empty-card">
            <img src="/favicon.svg" alt="" width={52} height={52} />
            <h2>Connect Zoho Mail next</h2>
            <p>
              Your MailX server and this client are wired up. Milestone M1 adds the Zoho IMAP
              connection, syncs every folder on the mailbox (Inbox, Notification, Newsletter,
              Spam, Sent, Drafts, Archive, Snoozed, Templates, Trash), and fills this list with
              your real mail.
            </p>
            <ul className="mx-checklist">
              <li><span>✓</span> Account auth on web and Android</li>
              <li><span>✓</span> Local SQLite index + full-text search schema</li>
              <li><span>○</span> Zoho IMAP account connect + sync (M1)</li>
              <li><span>○</span> Reading pane, compose, push notifications (M1–M4)</li>
            </ul>
          </div>
        </section>
      </div>
    </div>
  )
}
