import type { MailXSettings } from './api'

export type ThemePreference = MailXSettings['theme']

/** Apply the saved theme to <html> and remember it for the pre-hydration snippet. */
export function applyThemePreference(theme: ThemePreference): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  if (theme === 'system') root.removeAttribute('data-theme')
  else root.dataset.theme = theme
  try {
    window.localStorage.setItem('mx-theme', theme)
  } catch {
    // Private mode/storage disabled — the server setting still applies on fetch.
  }
}
