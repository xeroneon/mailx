/* MailX PWA service worker — caches the offline shell and static assets only.
 * Mail content and /api responses are never cached (private, always fresh). */
const CACHE_NAME = 'mailx-shell-v2'
const PRECACHE = [
  '/offline.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icon-192.png',
  '/icon-512.png',
  '/apple-touch-icon.png',
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return

  // Navigations: network first (skip HTTP cache so a dead connection is
  // detected), offline fallback. Never cache authenticated HTML.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-store' }).catch(async () => {
        const cache = await caches.open(CACHE_NAME)
        const offline = await cache.match('/offline.html')
        return offline ?? new Response('MailX is offline.', { status: 503 })
      }),
    )
    return
  }

  // Static assets: stale-while-revalidate.
  const destination = request.destination
  if (['style', 'script', 'font', 'image', 'manifest'].includes(destination)) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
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
