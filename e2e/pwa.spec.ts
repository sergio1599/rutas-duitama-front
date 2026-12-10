import { expect, test as base } from '@playwright/test'
import type { Page } from '@playwright/test'
import { resolve } from 'node:path'
import { selectMode } from './navigation'

const tileOrigin = 'https://tiles.a3.test'
const apiOrigin = 'https://api.planner.test'
// Context routes also see requests issued by the service worker.
const test = base.extend<{ isolatedNetwork: void }>({
  isolatedNetwork: [async ({ context, baseURL }, use) => {
    const localOrigin = new URL(baseURL!).origin
    await context.route('**/*', route => {
      const url = new URL(route.request().url())
      if (url.origin === localOrigin) return route.continue()
      if (url.origin === tileOrigin) return route.fulfill({ path: resolve('e2e/fixtures/tile.png'), contentType: 'image/png' })
      return route.abort('blockedbyclient')
    })
    await use(undefined)
  }, { auto: true }],
})

async function waitForControl(page: Page) {
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state ?? 'none'), { timeout: 15000 }).toBe('activated')
}

async function cachedUrls(page: Page) {
  return page.evaluate(async () => {
    const urls: string[] = []
    for (const name of await caches.keys()) {
      for (const request of await (await caches.open(name)).keys()) urls.push(request.url)
    }
    return urls
  })
}

test('manifest stays within the deployment base', async ({ page, request }) => {
  await page.goto('./')
  const href = await page.locator('link[rel="manifest"]').getAttribute('href', { timeout: 3000 })
  const url = new URL(href!, page.url())
  const response = await request.get(url.href)
  expect(response.ok()).toBe(true)
  expect(response.headers()['content-type']).toMatch(/manifest\+json|application\/json/)
  const manifest = await response.json()
  expect(manifest.display).toBe('standalone')
  for (const value of [manifest.id, manifest.start_url, manifest.scope]) {
    expect(new URL(value, url)).toEqual(new URL('./', page.url()))
  }
  expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(['192x192', '512x512', '512x512'])
  for (const icon of manifest.icons) {
    const iconUrl = new URL(icon.src, url)
    expect(iconUrl.href.startsWith(page.url())).toBe(true)
    const image = await request.get(iconUrl.href)
    expect(image.headers()['content-type']).toContain('image/png')
  }
  expect(manifest.icons.map((icon: { purpose?: string }) => icon.purpose ?? 'any')).toEqual(['any', 'any', 'maskable'])
  const touchHref = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href')
  const touchUrl = new URL(touchHref!, page.url())
  expect(touchUrl.href.startsWith(page.url())).toBe(true)
  expect((await request.get(touchUrl.href)).headers()['content-type']).toContain('image/png')
})

test('reopens offline after the first online load and shows a route never opened', async ({ page, context }) => {
  await page.goto('./')
  await waitForControl(page)
  await context.setOffline(true)
  const dataResponses: { url: string, fromWorker: boolean }[] = []
  page.on('response', response => {
    if (response.url().includes('/data/catalog/')) dataResponses.push({ url: response.url(), fromWorker: response.fromServiceWorker() })
  })
  await page.reload()
  await selectMode(page, 'Explorar rutas')
  const selector = page.getByRole('combobox', { name: 'Sentido del recorrido' })
  await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(1)
  await page.getByRole('combobox', { name: 'Ruta histórica' }).fill('A10')
  await page.getByRole('combobox', { name: 'Ruta histórica' }).press('Enter')
  await selector.fill('A10-2')
  await selector.press('Enter')
  await expect(page.getByRole('status')).toContainText('A10-2 disponible')
  await expect(page.locator('section[aria-labelledby="details-heading"]')).toContainText('A10-2')
  await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(1)
  // Catalog, manifest and the unopened GeoJSON pass the app's SHA256 checks straight from Cache Storage.
  expect(dataResponses.map(response => response.url.split('/data/catalog/')[1])).toEqual(expect.arrayContaining(['manifest.json', 'catalog.json', 'A10-2-candidate.geojson']))
  expect(dataResponses.filter(response => !response.fromWorker)).toEqual([])
  await expect(page.locator('.leaflet-control-attribution').getByRole('link', { name: /OpenStreetMap/ })).toBeVisible()
})

test('keeps the route and attribution readable offline without tiles', async ({ page, context }) => {
  await page.goto('./')
  await waitForControl(page)
  await context.route(`${tileOrigin}/**`, route => route.abort('internetdisconnected'))
  await context.setOffline(true)
  await page.reload()
  await selectMode(page, 'Explorar rutas')
  await expect(page.getByText(/Fondo del mapa no disponible/)).toBeVisible()
  await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(1)
  await expect(page.locator('.leaflet-control-attribution').getByRole('link', { name: /OpenStreetMap/ })).toBeVisible()
})

test('caches only the build inventory of its own scope', async ({ page }) => {
  await page.goto('./')
  await waitForControl(page)
  await selectMode(page, 'Explorar rutas')
  await expect(page.locator('.leaflet-tile-loaded').first()).toBeVisible()
  const urls = await cachedUrls(page)
  const base = new URL('./', page.url()).href
  expect(urls).toContain(base)
  expect(urls).toContain(`${base}data/catalog/catalog.json`)
  expect(urls).toContain(`${base}data/catalog/A10-2-candidate.geojson`)
  expect(urls).toContain(`${base}manifest.webmanifest`)
  expect(urls.filter(url => !url.startsWith(base))).toEqual([])
  expect(urls.filter(url => url.includes(tileOrigin) || url.includes(apiOrigin) || url.endsWith('.map') || url.endsWith('/sw.js'))).toEqual([])
  expect((await page.evaluate(() => caches.keys())).every(name => name.includes('/piloto/'))).toBe(true)
})

test('does not serve unknown routes or other origins while offline', async ({ page, context }) => {
  await page.goto('./')
  await waitForControl(page)
  // Replace the tile fixture: only a cache hit could answer now.
  await context.route(`${tileOrigin}/**`, route => route.abort('internetdisconnected'))
  await context.setOffline(true)
  const results = await page.evaluate(async origins => {
    const attempt = (url: string, init?: RequestInit) => fetch(url, init).then(response => response.status, () => 'failed')
    return {
      unknown: await attempt('./otra-ruta'),
      unknownData: await attempt('./data/catalog/no-existe.json'),
      tile: await attempt(`${origins.tileOrigin}/1/1/1.png`),
      planner: await attempt(`${origins.apiOrigin}/plan`, { method: 'POST', body: '{}' }),
    }
  }, { tileOrigin, apiOrigin })
  expect(results).toEqual({ unknown: 'failed', unknownData: 'failed', tile: 'failed', planner: 'failed' })
  await expect(page.goto('./otra-ruta')).rejects.toThrow()
})

test('a failed precache download keeps the worker from activating', async ({ page, context }) => {
  await context.route('**/data/catalog/A10-2-candidate.geojson', route => route.fulfill({ status: 500, body: 'error' }))
  await page.goto('./')
  const state = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration()
    const worker = registration?.installing ?? registration?.waiting ?? registration?.active
    if (!worker) return 'none'
    if (worker.state !== 'redundant' && worker.state !== 'activated') {
      await new Promise(done => worker.addEventListener('statechange', function check() {
        if (worker.state === 'redundant' || worker.state === 'activated') { worker.removeEventListener('statechange', check); done(undefined) }
      }))
    }
    return worker.state
  })
  expect(state).toBe('redundant')
  expect(await cachedUrls(page)).toEqual([])
})
