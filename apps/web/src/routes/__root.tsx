/// <reference types="vite/client" />
import type { QueryClient } from '@tanstack/react-query'
import { HeadContent, Outlet, Scripts, createRootRouteWithContext } from '@tanstack/react-router'
import { useEffect } from 'react'
import tokensCss from '@mailx/ui/tokens.css?url'
import type * as React from 'react'
import appCss from '~/styles/app.css?url'
import paperSignalCss from '~/styles/paper-signal.css?url'
import paperSignalDarkCss from '~/styles/paper-signal-dark.css?url'
import { initThemeScript } from '~/lib/theme'
import { hydrateQueryCache, startQueryCachePersistence } from '~/lib/query-persist'

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient
}>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
      { name: 'theme-color', content: '#f0efe8' },
      { title: 'MailX' },
      { name: 'description', content: 'Your own Zoho Mail client.' },
      { name: 'apple-mobile-web-app-capable', content: 'yes' },
      { name: 'apple-mobile-web-app-title', content: 'MailX' },
      { name: 'apple-mobile-web-app-status-bar-style', content: 'default' },
    ],
    links: [
      { rel: 'stylesheet', href: tokensCss },
      { rel: 'stylesheet', href: appCss },
      { rel: 'stylesheet', href: paperSignalCss },
      { rel: 'stylesheet', href: paperSignalDarkCss },
      { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
      { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32x32.png' },
      { rel: 'icon', type: 'image/png', sizes: '16x16', href: '/favicon-16x16.png' },
      { rel: 'manifest', href: '/manifest.webmanifest' },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
    ],
  }),
  component: RootComponent,
})

function RootComponent() {
  const { queryClient } = Route.useRouteContext()
  useEffect(() => {
    hydrateQueryCache(queryClient)
  }, [queryClient])
  useEffect(() => startQueryCachePersistence(queryClient), [queryClient])
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js?v=7').catch(() => {
        // PWA offline shell is optional; the app works online without it.
      })
    }
  }, [])
  return (
    <RootDocument>
      <Outlet />
    </RootDocument>
  )
}

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: initThemeScript }} />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}
