/* MailX PWA service worker (M9).
 * - App shell + static assets: cached for offline boot/read.
 * - GET /api/v1 responses (messages, folders, accounts, auth/me, opened
 *   attachments): network-first, cached copy served only when offline.
 *   Auth-changing POSTs clear the private caches.
 * - Navigation: network-first; caches the generic `/` app shell (SSR contains
 *   only the loading shell, never mail data) and falls back to it offline.
 */
const SHELL_CACHE = 'mailx-shell-v7'
const NAV_CACHE = 'mailx-nav-v7'
const API_CACHE = 'mailx-api-v7'
const MEDIA_CACHE = 'mailx-media-v7'
const PRIVATE_CACHES = [API_CACHE, MEDIA_CACHE]
const ALL_CACHES = [SHELL_CACHE, NAV_CACHE, API_CACHE, MEDIA_CACHE]
const PRECACHE = [
  '/offline.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/favicon-16x16.png',
  '/favicon-32x32.png',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
  '/fonts/archivo-var.woff2',
  '/fonts/anton.woff2',
  '/fonts/plex-mono-400.woff2',
  '/fonts/plex-mono-500.woff2',
  '/fonts/plex-mono-600.woff2',
]
const API_CACHE_MAX_ENTRIES = 160
const MEDIA_CACHE_MAX_ENTRIES = 40
const MEDIA_MAX_BYTES = 5 * 1024 * 1024
const PRIVATE_PATH_SKIP = /\/(auth\/sessions|tokens)(\/|$)/

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => !ALL_CACHES.includes(key)).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  )
})

async function pruneCache(cacheName, maxEntries) {
  const cache = await caches.open(cacheName)
  const keys = await cache.keys()
  for (let index = 0; index < keys.length - maxEntries; index += 1) {
    await cache.delete(keys[index])
  }
}

async function clearPrivateCaches() {
  await Promise.all(PRIVATE_CACHES.map((name) => caches.delete(name)))
}

async function cacheApiGet(request, url) {
  const isMedia = url.pathname.startsWith('/api/v1/attachments/')
  const cacheName = isMedia ? MEDIA_CACHE : API_CACHE
  try {
    const response = await fetch(request, { cache: 'no-store' })
    if (response.ok && !PRIVATE_PATH_SKIP.test(url.pathname)) {
      const length = Number(response.headers.get('content-length') || '0')
      if (!isMedia || length <= MEDIA_MAX_BYTES) {
        const cache = await caches.open(cacheName)
        await cache.put(request, response.clone())
        await pruneCache(cacheName, isMedia ? MEDIA_CACHE_MAX_ENTRIES : API_CACHE_MAX_ENTRIES)
      }
    }
    return response
  } catch (err) {
    const cached = await caches.match(request, { cacheName })
    if (cached) return cached
    return new Response(
      JSON.stringify({
        ok: false,
        error: { code: 'offline_no_cache', message: 'Offline — this content has not been cached yet.' },
      }),
      { status: 503, headers: { 'Content-Type': 'application/json' } },
    )
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // Auth boundary: clear private cached mail when logging in/out.
  if (request.method === 'POST' && /^\/api\/v1\/auth\/(login|signup|logout)$/.test(url.pathname)) {
    event.respondWith(
      fetch(request).then(async (response) => {
        if (response.ok) await clearPrivateCaches()
        return response
      }),
    )
    return
  }

  if (request.method !== 'GET') return

  if (url.pathname.startsWith('/api/')) {
    event.respondWith(cacheApiGet(request, url))
    return
  }

  // Navigations: network first (skip HTTP cache so a dead connection is
  // detected); offline fallback to the cached generic app shell.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-store' })
        .then(async (response) => {
          if (response.ok && (url.pathname === '/' || url.pathname === '/login')) {
            const cache = await caches.open(NAV_CACHE)
            await cache.put(url.pathname, response.clone())
          }
          return response
        })
        .catch(async () => {
          const nav = await caches.open(NAV_CACHE)
          const appShell = await nav.match('/')
          if (appShell) return appShell
          const shell = await caches.open(SHELL_CACHE)
          const offline = await shell.match('/offline.html')
          return offline ?? new Response('MailX is offline.', { status: 503 })
        }),
    )
    return
  }

  // Static assets: stale-while-revalidate.
  const destination = request.destination
  if (['style', 'script', 'font', 'image', 'manifest'].includes(destination)) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        const cached = await cache.match(request)
        const network = fetch(request)
          .then((response) => {
            if (response && response.ok) cache.put(request, response.clone())
            return response
          })
          .catch(() => undefined)
        return cached ?? (await network) ?? new Response('', { status: 504 })
      }),
    )
  }
})
