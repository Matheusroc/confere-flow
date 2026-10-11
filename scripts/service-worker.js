const CACHE_NAME = 'confereflow-shell-__BUILD_ID__'
const PRECACHE_URLS = __PRECACHE_URLS__
const APP_ROOT = new URL('./', self.registration.scope).toString()

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then(async (keys) => {
    const versions = keys.filter((key) => key.startsWith('confereflow-shell-'))
    // Cache names include a build timestamp. Keep the current and two previous
    // shells so an already-open tab can still load its hashed JS/CSS after deploy.
    const previousVersions = versions
      .filter((key) => key !== CACHE_NAME)
      .sort((left, right) => Number(left.slice('confereflow-shell-'.length)) - Number(right.slice('confereflow-shell-'.length)))
      .slice(0, -2)
    await Promise.all(previousVersions.map((key) => caches.delete(key)))
    await self.clients.claim()
  }))
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(APP_ROOT)) return

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request, { cache: 'no-store' }).then((response) => {
      if (response.ok) {
        const copy = response.clone()
        void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy))
      }
      return response
    }).catch(async () => {
      const currentCache = await caches.open(CACHE_NAME)
      return (await currentCache.match(request)) ?? (await currentCache.match(APP_ROOT)) ?? Response.error()
    }))
    return
  }

  event.respondWith(caches.match(request).then((cached) => cached ?? fetch(request).then((response) => {
    if (response.ok) {
      const copy = response.clone()
      void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy))
    }
    return response
  })))
})
