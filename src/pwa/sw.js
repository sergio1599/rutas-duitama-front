/* Rutas Duitama service worker. scripts/pwa-build.ts injects this build's inventory. */
const PRECACHE = self.__PWA_PRECACHE__
const SCOPE = self.registration.scope
// Scope in the name keeps root and subdirectory installs on the same origin apart.
const PREFIX = `rutas-duitama:${SCOPE}:`
const CACHE = `${PREFIX}${PRECACHE.version}`
const START = new URL('./', SCOPE).href
const INDEX = new URL('index.html', SCOPE).href
const URLS = new Set(PRECACHE.urls.map(url => new URL(url, SCOPE).href))

// Navigations reject redirected responses, so store a plain copy.
async function download(url) {
  const response = await fetch(new Request(url, { cache: 'reload', credentials: 'same-origin' }))
  if (!response.ok) throw new Error(`Precache ${url}: HTTP ${response.status}`)
  if (!response.redirected) return response
  return new Response(await response.blob(), { status: response.status, statusText: response.statusText, headers: response.headers })
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    // Download everything first: one failure rejects install and the previous version stays active.
    const responses = await Promise.all([...URLS].map(async url => [url, await download(url)]))
    const cache = await caches.open(CACHE)
    try {
      await Promise.all(responses.map(([url, response]) => cache.put(url, response)))
    } catch (error) {
      await caches.delete(CACHE)
      throw error
    }
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})

function cacheKey(request) {
  if (request.method !== 'GET') return undefined
  const url = new URL(request.url)
  url.hash = ''
  if (request.mode === 'navigate') {
    const page = `${url.origin}${url.pathname}`
    return page === START || page === INDEX ? START : undefined
  }
  return URLS.has(url.href) ? url.href : undefined
}

self.addEventListener('fetch', event => {
  const key = cacheKey(event.request)
  if (!key) return
  event.respondWith((async () => {
    const cached = await (await caches.open(CACHE)).match(key)
    return cached ?? fetch(event.request)
  })())
})

// Only the page's "Actualizar" click sends this. With other app windows open, swapping
// versions under them could mix catalog files, so ask the user to close them first.
self.addEventListener('message', event => {
  if (event.data?.type !== 'REQUEST_UPDATE') return
  const port = event.ports[0]
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    if (windows.filter(client => client.url.startsWith(SCOPE)).length > 1) {
      port?.postMessage({ type: 'CLOSE_OTHER_TABS' })
      return
    }
    await self.skipWaiting()
  })())
})
