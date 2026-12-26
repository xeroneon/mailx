import { createMiddleware, createStart } from '@tanstack/react-start'
import { setResponseHeader } from '@tanstack/react-start/server'

function cspDirectives(): string {
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "frame-src 'self'",
    "worker-src 'self' blob:",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
  ].join('; ')
}

function securityHeadersMap(): Record<string, string> {
  return {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Content-Security-Policy': cspDirectives(),
  }
}

/** Security headers on every response, and an http → https redirect behind a proxy. */
const securityHeaders = createMiddleware({ type: 'request' }).server(async ({ next, request }) => {
  const url = new URL(request.url)
  const forwarded = (request.headers.get('x-forwarded-proto') ?? '')
    .split(',')[0]
    ?.trim()
    .toLowerCase()
  const host = (request.headers.get('host') ?? url.host).split(':')[0] ?? ''
  const isPublicHost = /\.xeroneon\.dev$/i.test(host)

  if (isPublicHost && forwarded === 'http') {
    return new Response(null, {
      status: 308,
      headers: { location: `https://${url.host}${url.pathname}${url.search}` },
    })
  }

  const result = await next()
  try {
    for (const [name, value] of Object.entries(securityHeadersMap())) {
      setResponseHeader(name, value)
    }
    if (host && forwarded === 'https') {
      setResponseHeader('Strict-Transport-Security', 'max-age=31536000')
    }
  } catch {
    // Header setting is best-effort; never fail a request over it.
  }
  return result
})

export const startInstance = createStart(() => ({
  requestMiddleware: [securityHeaders],
}))
