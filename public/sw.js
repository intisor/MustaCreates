// v2 drops the v1 cache, which may hold a copy of a 20 MB model part taken before
// `/models/` was skipped here.
const CACHE = 'mustacreates-v2'
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png']
/** The AI's own copy of the model. Activating a new worker must not throw 63 MB away. */
const AI_CACHE = 'mustacreates-ai-v1'

/**
 * Writes to Cache Storage, and never lets that write break the page.
 *
 * On a phone with little space `cache.put` can reject, sometimes with a
 * `NetworkError` while streaming a big file. The network copy is still good, so a
 * failed write is a console warning, not a failed fetch.
 */
async function keep(key, response) {
  try {
    const cache = await caches.open(CACHE)
    await cache.put(key, response)
  } catch (error) {
    console.warn('[sw] could not keep', typeof key === 'string' ? key : key.url, error)
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      await cache.addAll(SHELL)
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      const stale = keys.filter((key) => key !== CACHE && key !== AI_CACHE)
      await Promise.all(stale.map((key) => caches.delete(key)))
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // The AI keeps its own copy of the model in `mustacreates-ai-v1`, already joined
  // from its parts. Caching those parts here too would put 126 MB on the phone.
  if (url.pathname.startsWith('/models/')) return

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(request)
          // Not awaited: a slow or refused cache write must not hold up the page.
          void keep('/index.html', fresh.clone())
          return fresh
        } catch {
          const cache = await caches.open(CACHE)
          return (await cache.match('/index.html')) || (await cache.match('/')) || Response.error()
        }
      })(),
    )
    return
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE)
      const hit = await cache.match(request)
      if (hit) return hit
      const fresh = await fetch(request)
      if (fresh.ok) void keep(request, fresh.clone())
      return fresh
    })(),
  )
})
