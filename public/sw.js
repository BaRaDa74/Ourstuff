// App shell only. Anything that is not same-origin is left alone, so Supabase
// requests and storage downloads always go straight to the network.
//
// Bump CACHE on every release: the activate handler deletes other caches, which
// is what stops an old build from being pinned in a browser after a deploy.
const CACHE = 'relay-v3'
const SHELL = ['/', '/manifest.webmanifest', '/icon.svg', '/icon-192.png', '/icon-512.png']

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => Promise.allSettled(SHELL.map((path) => cache.add(path))))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  // Navigations revalidate, so a deploy is picked up on the next load instead of
  // being masked by a cached copy of index.html.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'reload' })
        .then(async (response) => {
          const cache = await caches.open(CACHE)
          await cache.put('/index.html', response.clone())
          return response
        })
        .catch(
          async () =>
            (await caches.match('/index.html')) ?? (await caches.match('/')) ?? Response.error(),
        ),
    )
    return
  }

  // Assets are content-hashed, so a cache hit is always the right bytes.
  event.respondWith(
    caches.match(request).then((hit) => {
      if (hit) return hit
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put(request, copy))
        }
        return response
      })
    }),
  )
})
