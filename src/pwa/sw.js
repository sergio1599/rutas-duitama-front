/* Rutas Duitama service worker. scripts/pwa-build.ts injects this build's inventory. */
const PRECACHE = self.__PWA_PRECACHE__
const SCOPE = self.registration.scope
// Scope in the name keeps root and subdirectory installs on the same origin apart.
const PREFIX = `rutas-duitama:${SCOPE}:`
const CACHE = `${PREFIX}${PRECACHE.version}`
const START = new URL('./', SCOPE).href
const INDEX = new URL('index.html', SCOPE).href
const URLS = new Set(PRECACHE.urls.map(url => new URL(url, SCOPE).href))
const EXPECTED = new Map(PRECACHE.urls.map(url => [new URL(url, SCOPE).href, PRECACHE.integrity[url]]))

const hex = buffer => [...new Uint8Array(buffer)].map(byte => byte.toString(16).padStart(2, '0')).join('')

// Only the exact bytes of this build are cached: a rewrite to index.html or a stale CDN
// copy fails the SHA256 check and the install. The plain copy also drops redirect flags,
// which navigations reject.
async function download(url) {
  const response = await fetch(new Request(url, { cache: 'reload', credentials: 'same-origin' }))
  if (!response.ok) throw new Error(`Precache ${url}: HTTP ${response.status}`)
  const body = await response.arrayBuffer()
  if (hex(await crypto.subtle.digest('SHA-256', body)) !== EXPECTED.get(url)) throw new Error(`Precache ${url}: SHA256 no coincide`)
  return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers })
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

// A waiting worker sees no controlled clients, and an in-scope URL may belong to a nested
// deployment (root and /piloto/ on one origin). Each page answers with the scope of its own
// registration; a page that does not answer in time (older build, frozen tab) still counts.
function sameDeployment(client) {
  return new Promise(resolve => {
    const channel = new MessageChannel()
    const timer = setTimeout(() => finish(true), 500)
    function finish(result) {
      clearTimeout(timer)
      channel.port1.close()
      resolve(result)
    }
    channel.port1.onmessage = event => finish(event.data?.type !== 'SCOPE' || event.data.scope === SCOPE)
    client.postMessage({ type: 'WHICH_SCOPE' }, [channel.port2])
  })
}

// Only the page's "Actualizar" click sends this. With other app windows open, swapping
// versions under them could mix catalog files, so ask the user to close them first.
self.addEventListener('message', event => {
  if (event.data?.type !== 'REQUEST_UPDATE') return
  const port = event.ports[0]
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const inScope = windows.filter(client => client.url.startsWith(SCOPE))
    const ours = await Promise.all(inScope.map(sameDeployment))
    if (ours.filter(Boolean).length > 1) {
      port?.postMessage({ type: 'CLOSE_OTHER_TABS' })
      return
    }
    await self.skipWaiting()
  })())
})
