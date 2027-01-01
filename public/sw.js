// Only immutable Vite bundles and our public icons are eligible for offline fallback.
const prefix = 'windreach-static-'
const version = prefix + 'v1'
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys()
      await Promise.all(
        names.filter((n) => n.startsWith(prefix) && n !== version).map((n) => caches.delete(n)),
      )
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const r = event.request
  if (
    r.method !== 'GET' ||
    r.mode === 'websocket' ||
    r.headers.has('upgrade') ||
    r.headers.has('authorization') ||
    r.headers.has('range')
  )
    return
  const u = new URL(r.url)
  if (
    u.origin !== self.location.origin ||
    !/^https?:$/.test(u.protocol) ||
    /(^|\.)supabase\.co$/i.test(u.hostname) ||
    /\/(functions|rest|auth|realtime)(\/|$)/i.test(u.pathname)
  )
    return

  // Never serve a cached deployment shell or persist session links.
  if (r.mode === 'navigate' || u.pathname === '/index.html') {
    event.respondWith(
      fetch(r, { cache: 'no-store' }).catch(
        () =>
          new Response(
            '<!doctype html><meta name="viewport" content="width=device-width"><title>Windreach</title><body style="background:#120e0a;color:#ffe3a2;text-align:center;padding:20vh 1rem;font:18px system-ui">Windreach requires a connection. <a style="color:inherit" href="/">Retry</a>',
            {
              status: 503,
              headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
            },
          ),
      ),
    )
    return
  }
  if (
    u.search ||
    !(
      /^\/assets\/[\w.-]+-[\w-]{8,}\.(?:js|css|woff2)$/.test(u.pathname) ||
      /^\/icons\/(?:icon-192|icon-512|icon-maskable-512|apple-touch-icon)\.png$/.test(u.pathname)
    )
  )
    return
  // Cache writes run outside the critical path for loading scripts and fonts.
  const network = fetch(r)
  event.waitUntil(network.then((response) => remember(r, response)).catch(() => {}))
  event.respondWith(
    network.catch(async (error) => {
      const fallback = await caches.match(r, { cacheName: version })
      if (fallback) return fallback
      throw error
    }),
  )
})

async function remember(request, response) {
  if (
    response.status === 200 &&
    response.type === 'basic' &&
    !response.redirected &&
    !/no-store|private/i.test(response.headers.get('cache-control') || '') &&
    /^(?:application\/javascript|text\/(?:javascript|css)|font\/woff2|image\/png)\b/i.test(
      response.headers.get('content-type') || '',
    )
  ) {
    const copy = response.clone()
    const cache = await caches.open(version)
    await cache.put(request, copy)
    const keys = await cache.keys()
    if (keys.length > 40) await Promise.all(keys.slice(0, -40).map((k) => cache.delete(k)))
  }
}
