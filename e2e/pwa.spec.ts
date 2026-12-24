import { expect, test as base } from '@playwright/test'
import type { Page } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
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

// Registration starts after the load event and a failed first install removes it, so record
// the installing worker's final state from the moment register() resolves.
async function trackWorkerState(page: Page) {
  await page.addInitScript(() => {
    const record = window as unknown as { workerState?: string }
    const register = navigator.serviceWorker.register.bind(navigator.serviceWorker)
    navigator.serviceWorker.register = async (...args) => {
      const registration = await register(...args)
      const worker = registration.installing ?? registration.waiting ?? registration.active
      const settle = () => { if (worker && (worker.state === 'redundant' || worker.state === 'activated')) record.workerState = worker.state }
      worker?.addEventListener('statechange', settle)
      settle()
      return registration
    }
  })
}

async function settledWorkerState(page: Page) {
  await expect.poll(() => page.evaluate(() => (window as unknown as { workerState?: string }).workerState ?? 'pending'), { timeout: 15000 }).not.toBe('pending')
  return page.evaluate(() => (window as unknown as { workerState?: string }).workerState)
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
  await expect(page.getByText('Recorrido A10-2 disponible')).toBeVisible()
  await expect(page.locator('section[aria-labelledby="details-heading"]')).toContainText('A10-2')
  await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(1)
  // Catalog, manifest and the unopened GeoJSON pass the app's SHA256 checks straight from Cache Storage.
  expect(dataResponses.map(response => response.url.split('/data/catalog/')[1])).toEqual(expect.arrayContaining(['manifest.json', 'catalog.json', 'A10-2-candidate.geojson']))
  for (const id of ['A1-1', 'A1-2', 'B7-1', 'B7-2']) {
    await page.goto(`./?ruta=${id}`)
    await expect(page.getByText(`Recorrido ${id} disponible`)).toBeVisible()
    await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(1)
    expect(dataResponses).toContainEqual(expect.objectContaining({
      url: expect.stringContaining(`/data/catalog/${id}-candidate.geojson`), fromWorker: true,
    }))
  }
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

test('a wrong file served with status 200 keeps the worker from activating', async ({ page, context }) => {
  // e.g. an SPA rewrite answering index.html for a catalog file.
  await context.route('**/data/catalog/catalog.json', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Rutas Duitama</title>' }))
  await trackWorkerState(page)
  await page.goto('./')
  const state = await settledWorkerState(page)
  expect(state).toBe('redundant')
  expect(await cachedUrls(page)).toEqual([])
})

test('a failed precache download keeps the worker from activating', async ({ page, context }) => {
  await context.route('**/data/catalog/A10-2-candidate.geojson', route => route.fulfill({ status: 500, body: 'error' }))
  await trackWorkerState(page)
  await page.goto('./')
  const state = await settledWorkerState(page)
  expect(state).toBe('redundant')
  expect(await cachedUrls(page)).toEqual([])
})

async function openMenuIfCollapsed(page: Page) {
  const menu = page.getByRole('button', { name: 'Menú de navegación' })
  if (await menu.isVisible() && await menu.getAttribute('aria-expanded') === 'false') await menu.click()
}

test('offline planner keeps typed places and searches again once the connection returns', async ({ page, context }) => {
  const apiRequests: string[] = []
  context.on('request', request => { if (request.url().startsWith(apiOrigin)) apiRequests.push(request.url()) })
  await page.goto('./')
  await waitForControl(page)
  await context.setOffline(true)
  await expect(page.getByText('Sin conexión. Puedes explorar los recorridos históricos')).toHaveCount(1)
  const origin = page.getByRole('combobox', { name: 'Origen' })
  await origin.fill('Parque principal')
  await expect(origin).toBeEditable()
  await page.waitForTimeout(800)
  expect(apiRequests).toEqual([])
  await expect(page.getByRole('button', { name: 'Buscar viajes' })).toBeDisabled()
  await expect(page.getByText(/La búsqueda de lugares y de viajes requiere conexión/)).toBeVisible()
  await context.setOffline(false)
  await expect(page.getByText('Sin conexión. Puedes explorar los recorridos históricos')).toHaveCount(0)
  await expect.poll(() => apiRequests.length).toBeGreaterThan(0)
  await expect(origin).toHaveValue('Parque principal')
})

test('install action uses the browser prompt once and disappears after a dismissal', async ({ page }, info) => {
  await page.goto('./')
  await expect(page.getByRole('button', { name: 'Instalar app' })).toHaveCount(0)
  await page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true }) as Event & { prompt: () => Promise<void>, userChoice: Promise<unknown> }
    const record = window as unknown as { prompts: number }
    record.prompts = 0
    event.prompt = async () => { record.prompts += 1 }
    event.userChoice = Promise.resolve({ outcome: 'dismissed', platform: 'web' })
    window.dispatchEvent(event)
  })
  await openMenuIfCollapsed(page)
  const install = page.getByRole('button', { name: 'Instalar app' })
  await expect(install).toBeVisible()
  await install.click()
  expect(await page.evaluate(() => (window as unknown as { prompts: number }).prompts)).toBe(1)
  await expect(install).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Explorar rutas' })).toBeVisible()
  // The action is gone: focus moves to the menu toggle on phones, to the content on desktop.
  const target = info.project.name === 'mobile' ? page.locator('[aria-controls="menu-movil"]') : page.locator('#contenido')
  await expect(target).toBeFocused()
})

test('an update waits for the click, asks to close other tabs, then reloads once into the new version', async ({ page, context }) => {
  await page.goto('./')
  await waitForControl(page)
  const oldCaches = await page.evaluate(() => caches.keys())
  expect(oldCaches).toHaveLength(1)
  const origin = page.getByRole('combobox', { name: 'Origen' })
  await origin.fill('Parque principal')
  const other = await context.newPage()
  await other.goto('./')
  await waitForControl(other)

  // Deploy a new build of the worker on the preview server: same files, different version.
  // Routes cannot intercept the worker script's update check, so the file changes on disk.
  const worker = 'dist-pwa-e2e/sw.js'
  const deployed = readFileSync(worker, 'utf8')
  writeFileSync(worker, deployed.replace(/"version":"([0-9a-f]+)"/, '"version":"$1-next"'))
  try {
  await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())!.update() })
  const update = page.getByRole('button', { name: 'Actualizar' })
  await expect(page.getByText('Actualización disponible')).toBeVisible({ timeout: 15000 })
  await expect(other.getByText('Actualización disponible')).toBeVisible({ timeout: 15000 })

  let loads = 0
  page.on('load', () => { loads += 1 })
  await update.click()
  await expect(page.getByRole('alert')).toContainText('Cierra las otras pestañas de Rutas Duitama')
  await expect(update).toBeEnabled()
  // Nothing reloaded: the form and the controlling (old) catalog stay in place.
  expect(loads).toBe(0)
  await expect(origin).toHaveValue('Parque principal')
  expect(await page.evaluate(() => navigator.serviceWorker.controller?.state)).toBe('activated')
  const both = await page.evaluate(() => caches.keys())
  expect(both).toEqual(expect.arrayContaining(oldCaches))
  expect(both).toHaveLength(2)
  await expect(other.getByRole('combobox', { name: 'Origen' })).toBeEditable()

  await other.close()
  await update.click()
  await expect.poll(() => loads, { timeout: 15000 }).toBe(1)
  await waitForControl(page)
  const remaining = await page.evaluate(() => caches.keys())
  expect(remaining).toHaveLength(1)
  expect(remaining[0]).toMatch(/-next$/)
  await expect(page.getByText('Actualización disponible')).toHaveCount(0)
  await page.waitForTimeout(500)
  expect(loads).toBe(1)
  } finally {
    writeFileSync(worker, deployed)
  }
})

test.describe('on iPhone Safari', () => {
  test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' })

  test('install help opens and closes from the keyboard and returns focus', async ({ page }) => {
    await page.goto('./')
    await openMenuIfCollapsed(page)
    const install = page.getByRole('button', { name: 'Instalar app' })
    await install.focus()
    await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog', { name: 'Instalar en iPhone o iPad' })
    await expect(dialog).toBeVisible()
    await expect(dialog).toContainText('Agregar a pantalla de inicio')
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(install).toBeFocused()
  })
})

test('status bar colour matches the header in both themes', async ({ page }) => {
  await page.goto('./')
  const colours = () => page.evaluate(() => {
    const toHex = (rgb: string) => '#' + rgb.match(/\d+/g)!.slice(0, 3).map(n => Number(n).toString(16).padStart(2, '0')).join('')
    return {
      header: toHex(getComputedStyle(document.querySelector('header')!).backgroundColor),
      meta: [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map(meta => meta.content),
    }
  })
  const first = await colours()
  expect(first.meta.every(colour => colour === first.header)).toBe(true)
  await page.getByRole('button', { name: /Cambiar a modo (claro|oscuro)/ }).click()
  const second = await colours()
  expect(second.header).not.toBe(first.header)
  expect(second.meta.every(colour => colour === second.header)).toBe(true)
})

test.describe('on Android Firefox, which has no install prompt', () => {
  test.use({ userAgent: 'Mozilla/5.0 (Android 15; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0' })

  test('install action explains the browser menu steps', async ({ page }) => {
    await page.goto('./')
    await openMenuIfCollapsed(page)
    await page.getByRole('button', { name: 'Instalar app' }).click()
    const dialog = page.getByRole('dialog', { name: 'Instalar en Android' })
    await expect(dialog).toContainText('menú del navegador (⋮)')
    await dialog.getByRole('button', { name: 'Entendido' }).click()
    await expect(dialog).toHaveCount(0)
  })
})

test('header clears the iOS status bar and notch at every width', async ({ page }) => {
  await page.goto('./')
  // Without viewport-fit=cover, iOS reports every safe-area inset as 0 and the header sits under the status bar.
  expect(await page.locator('meta[name="viewport"]').getAttribute('content')).toContain('viewport-fit=cover')
  const headerRules = await page.evaluate(() => {
    const rules: string[] = []
    const walk = (list: CSSRuleList, inMedia: string) => {
      for (const rule of list) {
        if (rule instanceof CSSMediaRule) { if (window.matchMedia(rule.conditionText).matches) walk(rule.cssRules, rule.conditionText) }
        else if (rule instanceof CSSStyleRule && /(^|[\s,])\._?header[_\w-]*($|[\s,{])/.test(rule.selectorText) && !rule.selectorText.includes(' ')) rules.push(rule.cssText)
      }
      return inMedia
    }
    for (const sheet of document.styleSheets) walk(sheet.cssRules, '')
    return rules.join('\n')
  })
  expect(headerRules).toContain('safe-area-inset-top')
  expect(headerRules).toContain('safe-area-inset-left')
  expect(headerRules).toContain('safe-area-inset-right')
})

test('header is a sticky, opaque, full-width bar so iOS skips its top-edge blur', async ({ page }, info) => {
  // iOS 26+ home-screen apps blur the top edge unless a fixed or sticky opaque box
  // at least 90% of the viewport wide covers it (WebKit colour-extension rule).
  test.skip(info.project.name !== 'mobile', 'The rule applies to phone-width installed apps')
  await page.goto('./')
  const header = await page.locator('header').evaluate(element => {
    const style = getComputedStyle(element)
    const box = element.getBoundingClientRect()
    return { position: style.position, top: style.top, alpha: style.backgroundColor.startsWith('rgba') ? style.backgroundColor : 'opaque', y: box.top, widthRatio: box.width / window.innerWidth }
  })
  expect(['sticky', 'fixed']).toContain(header.position)
  expect(header.top).toBe('0px')
  expect(header.alpha).toBe('opaque')
  expect(header.y).toBe(0)
  expect(header.widthRatio).toBeGreaterThanOrEqual(0.9)
})
