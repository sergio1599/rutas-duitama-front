import { selectMode } from './navigation'
import { expect, test as base } from '@playwright/test'
import type { Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import { catalogFixture, dynamicFixture } from '../src/test/catalogFixtures'
import { readFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const tileOrigin = 'https://tiles.a3.test'
// Leaflet replaces discarded tiles with this transparent image before removal.
const emptyTile = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs='
const tiles = /^https:\/\/tiles\.a3\.test\//
const screenshots = '.superpowers/sdd/2026-10-04-catalogo-historico/screenshots'
const test = base.extend<{ isolatedNetwork: void }>({
  isolatedNetwork: [async ({ page, baseURL }, use) => {
    const localOrigin = new URL(baseURL!).origin
    const unexpectedRequests: string[] = []
    // Abort unknown external requests before they can reach any real provider.
    await page.route('**/*', async route => {
      const url = new URL(route.request().url())
      if (url.origin === localOrigin) return route.continue()
      if (url.origin === tileOrigin) {
        return route.fulfill({ path: resolve('e2e/fixtures/tile.png'), contentType: 'image/png' })
      }
      unexpectedRequests.push(url.href)
      await route.abort('blockedbyclient')
    })
    await use(undefined)
    expect(unexpectedRequests, 'No unexpected external request may escape the browser fixtures').toEqual([])
  }, { auto: true }],
})

test('uses only fixture tiles regardless of inherited provider configuration', async ({ page }) => {
  await page.goto('./')
  await selectMode(page, 'Explorar rutas')
  await expect(page.getByRole('status')).toContainText('A3-1 disponible')
  await expect.poll(() => page.locator('.leaflet-tile').evaluateAll((images, allowed) => {
    const sources = images.map(image => image.getAttribute('src'))
    return {
      unexpected: sources.filter(url => url !== allowed.emptyTile && (!url || new URL(url).origin !== allowed.tileOrigin)),
      hasLoadedFixture: images.some(image => image.classList.contains('leaflet-tile-loaded') &&
        image.getAttribute('src') !== allowed.emptyTile && new URL(image.getAttribute('src')!).origin === allowed.tileOrigin),
    }
  }, { emptyTile, tileOrigin })).toEqual({ unexpected: [], hasLoadedFixture: true })
  await expect(page.getByText(/Fondo del mapa no disponible/)).toHaveCount(0)
})

async function expectHistoricalEndpoints(page: Page, id: 'A3-1' | 'A3-2') {
  const candidate = JSON.parse(readFileSync(`public/data/catalog/${id}-candidate.geojson`, 'utf8'))
  const coordinates: number[][] = candidate.features[0].geometry.coordinates
  await expect(page.locator('.leaflet-tile-loaded').first()).toBeVisible()
  const rendered = await page.locator('.leaflet-overlay-pane path').evaluate(element => {
    const path = element as SVGPathElement
    const numbers = path.getAttribute('d')!.match(/-?\d+(?:\.\d+)?/g)!.map(Number)
    const transform = path.getScreenCTM()!
    return [[numbers[0], numbers[1]], numbers.slice(-2)].map(([x, y]) => {
      const point = new DOMPoint(x, y).matrixTransform(transform)
      return [point.x, point.y]
    })
  })
  const tile = page.locator('.leaflet-tile-loaded').first()
  const anchor = await tile.boundingBox()
  const url = await tile.getAttribute('src')
  const [, z, x, y] = /\/(\d+)\/(\d+)\/(\d+)\.png/.exec(url!)!.map(Number)
  // Independent Web Mercator projection anchors source [longitude,latitude] to a rendered tile.
  for (const [index, coordinate] of [coordinates[0], coordinates.at(-1)!].entries()) {
    const [longitude, latitude] = coordinate
    const sine = Math.sin(latitude * Math.PI / 180)
    const scale = 256 * 2 ** z
    const expectedX = anchor!.x + (longitude + 180) / 360 * scale - x * 256
    const expectedY = anchor!.y + (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * scale - y * 256
    expect(Math.abs(rendered[index][0] - expectedX)).toBeLessThan(2)
    expect(Math.abs(rendered[index][1] - expectedY)).toBeLessThan(2)
  }
}

test('both directions, persistent map, keyboard fit, resize and subdirectory assets', async ({ page }, info) => {
  const requests: string[] = []
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('request', request => { if (request.url().includes('/data/')) requests.push(request.url()) })
  await page.goto('./')
  await selectMode(page, 'Explorar rutas')
  await expect(page.getByRole('heading', { name: 'Catálogo histórico' })).toBeVisible()
  const map = page.locator('.leaflet-container')
  const line = page.locator('.leaflet-overlay-pane path')
  const selector = page.getByRole('combobox', { name: 'Sentido del recorrido' })
  await expect(line).toHaveCount(1)
  await expect(page.locator('section[aria-labelledby="details-heading"]')).toContainText('Cerro Pino → San Luis')
  const original = await map.evaluate(element => (element as HTMLElement & { _leaflet_id: number })._leaflet_id)
  const firstPath = await line.getAttribute('d')
  await expectHistoricalEndpoints(page, 'A3-1')
  // Bounds must keep the rendered historical endpoints in the map viewport.
  if (info.project.name === 'mobile') {
    await expect(selector).toBeInViewport()
    await expect(page.getByText('Recorrido histórico de 2016. Operación actual sin confirmar')).toBeHidden()
    // Initial fold position varies with system-font wrapping; inspect the map by scrolling.
    await map.scrollIntoViewIfNeeded()
    await expect(line).toBeInViewport({ ratio: 1 })
  }
  const box = await line.boundingBox()
  const frame = await map.boundingBox()
  expect(box!.width).toBeGreaterThan(30)
  expect(box!.height).toBeGreaterThan(30)
  expect(box!.x).toBeGreaterThanOrEqual(frame!.x)
  expect(box!.y).toBeGreaterThanOrEqual(frame!.y)
  expect(box!.x + box!.width).toBeLessThanOrEqual(frame!.x + frame!.width)
  expect(box!.y + box!.height).toBeLessThanOrEqual(frame!.y + frame!.height)
  mkdirSync(screenshots, { recursive: true })
  await page.screenshot({ path: `${screenshots}/${info.project.name}-a3-1.png`, fullPage: true })
  await selector.focus()
  await selector.fill('san luis → cerro pino')
  await selector.press('ArrowDown')
  await selector.press('Enter')
  await expect(selector).toHaveValue(/^A3-2 ·/)
  await expect(selector).toBeFocused()
  await expect(page.locator('section[aria-labelledby="details-heading"]')).toContainText('San Luis → Cerro Pino')
  await expect(line).toHaveCount(1)
  await expect(line).not.toHaveAttribute('d', firstPath!)
  await expectHistoricalEndpoints(page, 'A3-2')
  expect(await map.evaluate(element => (element as HTMLElement & { _leaflet_id: number })._leaflet_id)).toBe(original)
  await page.screenshot({ path: `${screenshots}/${info.project.name}-a3-2.png`, fullPage: true })
  await map.scrollIntoViewIfNeeded()
  const fit = page.getByRole('button', { name: 'Centrar mapa' })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await fit.press('Enter')
  const relativePosition = () => line.evaluate(element => {
    const route = element.getBoundingClientRect()
    const frame = element.closest('.leaflet-container')!.getBoundingClientRect()
    return [Math.round(route.x - frame.x), Math.round(route.y - frame.y)]
  })
  const beforePan = await relativePosition()
  const area = await map.boundingBox()
  await page.mouse.move(area!.x + 100, area!.y + 100)
  await page.mouse.down()
  await page.mouse.move(area!.x + 280, area!.y + 180, { steps: 12 })
  await page.mouse.up()
  await expect.poll(relativePosition).not.toEqual(beforePan)
  await fit.focus()
  await fit.press('Enter')
  await expect(fit).toBeFocused()
  // Leaflet can round the fitted position differently by one CSS pixel after panning.
  await expect.poll(async () => {
    const afterFit = await relativePosition()
    return Math.max(...afterFit.map((coordinate, index) => Math.abs(coordinate - beforePan[index])))
  }).toBeLessThanOrEqual(1)
  await page.setViewportSize({ width: 540, height: 900 })
  await expect.poll(() => map.evaluate(element => element.clientWidth)).toBeLessThan(540)
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect((await map.boundingBox())!.height).toBeGreaterThan(250)
  expect(requests).toHaveLength(4)
  expect(requests.every(url => url.includes('/piloto/data/catalog/'))).toBe(true)
  const brokenAssets = await page.locator('script[src], link[rel=stylesheet]').evaluateAll(elements => elements.map(e => e.getAttribute('src') || e.getAttribute('href')).filter(url => !url?.startsWith('/piloto/')))
  expect(brokenAssets).toEqual([])
  expect(errors).toEqual([])
})

test('invalid selection clears its line; keyboard retry preserves map', async ({ page }) => {
  let invalid = true
  await page.route('**/data/catalog/A3-2-candidate.geojson', route => route.fulfill({
    contentType: 'application/json', body: invalid ? '{"type":"FeatureCollection","features":[]}' : readFileSync('public/data/catalog/A3-2-candidate.geojson', 'utf8'),
  }))
  await page.goto('./')
  await selectMode(page, 'Explorar rutas')
  const map = page.locator('.leaflet-container')
  const line = page.locator('.leaflet-overlay-pane path')
  await expect(line).toHaveCount(1)
  const original = await map.evaluate(element => (element as HTMLElement & { _leaflet_id: number })._leaflet_id)
  await page.getByRole('combobox', { name: 'Sentido del recorrido' }).fill('A3-2')
  await page.getByRole('combobox', { name: 'Sentido del recorrido' }).press('Enter')
  await expect(line).toHaveCount(0)
  await expect(page.locator('section[aria-labelledby="details-heading"]')).toHaveCount(0)
  await expect(page.getByRole('status')).toContainText('A3-2')
  invalid = false
  const retry = page.getByRole('button', { name: 'Reintentar carga' })
  await retry.focus()
  await retry.press('Enter')
  await expect(line).toHaveCount(1)
  await expect(page.locator('section[aria-labelledby="details-heading"]')).toContainText('A3-2')
  expect(await map.evaluate(element => (element as HTMLElement & { _leaflet_id: number })._leaflet_id)).toBe(original)
})

test('failed background keeps route, detail, warning and attribution readable', async ({ page }, info) => {
  await page.route(tiles, route => route.abort('failed'))
  await page.goto('./')
  await selectMode(page, 'Explorar rutas')
  await expect(page.getByText(/Fondo del mapa no disponible/)).toBeVisible()
  await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(1)
  await expect(page.locator('section[aria-labelledby="details-heading"]')).toContainText('Cerro Pino → San Luis')
  const notice = page.getByText('Recorrido histórico de 2016. Operación actual sin confirmar')
  if (info.project.name === 'mobile') await expect(notice).toBeHidden()
  else await expect(notice).toBeVisible()
  await expect(page.locator('.leaflet-control-attribution').getByRole('link', { name: /OpenStreetMap/ })).toBeVisible()
  mkdirSync(screenshots, { recursive: true })
  await page.screenshot({ path: `${screenshots}/${info.project.name}-background-error.png`, fullPage: true })
})

test('catalog-defined non-A3 candidate, route autocomplete keyboard and pending metadata without geometry requests', async ({ page }) => {
  const { catalog, bytes } = dynamicFixture()
  const pending = catalog.routes.find((entry: { id: string }) => entry.id === 'A1-1')
  pending.from = pending.to = pending.operator = null
  pending.source.timestamp = pending.source.license = pending.source.sha256 = null
  pending.reasons = ['source_unreadable', 'future_reason']
  const catalogBytes = JSON.stringify(catalog)
  const manifest = JSON.parse(readFileSync('public/data/catalog/manifest.json', 'utf8'))
  manifest.catalog_sha256 = createHash('sha256').update(catalogBytes).digest('hex')
  await page.route('**/data/catalog/manifest.json', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(manifest) }))
  await page.route('**/data/catalog/catalog.json', route => route.fulfill({ contentType: 'application/json', body: catalogBytes }))
  await page.route('**/data/catalog/A12-1-candidate.geojson', route => route.fulfill({ contentType: 'application/json', body: bytes }))
  const geometryRequests: string[] = []
  page.on('request', request => { if (request.url().endsWith('-candidate.geojson')) geometryRequests.push(request.url()) })
  await page.goto('./')
  await selectMode(page, 'Explorar rutas')
  const map = page.locator('.leaflet-container')
  const line = page.locator('.leaflet-overlay-pane path')
  await expect(line).toHaveCount(1)
  const original = await map.evaluate(element => (element as HTMLElement & { _leaflet_id: number })._leaflet_id)
  const routes = page.getByRole('combobox', { name: 'Ruta histórica' })
  await routes.click()
  expect(await page.getByRole('option').allTextContents()).toEqual(['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10', 'A11', 'A12', 'A13', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'C1', 'C2', 'C3', 'C5', 'C7', 'C8'])
  await routes.fill('A12')
  await routes.press('Enter')
  await expect(page.getByRole('status')).toContainText('A12-1 disponible')
  await expect(page.locator('section[aria-labelledby="details-heading"]')).toContainText('Sin documentar')
  await expect(line).toHaveCount(1)
  // Keyboard route selection keeps focus and resets to the first direction.
  await routes.focus()
  await routes.press('ArrowDown')
  await routes.press('Enter')
  await expect(routes).toHaveValue('A1')
  await expect(routes).toBeFocused()
  await expect(page.getByRole('combobox', { name: 'Sentido del recorrido' })).toHaveValue(/^A1-1 ·/)
  await expect(line).toHaveCount(0)
  const detail = page.locator('section[aria-labelledby="details-heading"]')
  await expect(detail).toContainText('Pendiente de revisión')
  await expect(detail).toContainText('No se pudo leer el archivo de origen')
  await expect(detail).toContainText('future reason')
  await expect(detail).not.toContainText('1970')
  await expect(page.getByRole('button', { name: 'Centrar mapa' })).toBeEnabled()
  expect(geometryRequests.map(url => new URL(url).pathname)).toEqual(['/piloto/data/catalog/A3-1-candidate.geojson', '/piloto/data/catalog/A12-1-candidate.geojson'])
  expect(await map.evaluate(element => (element as HTMLElement & { _leaflet_id: number })._leaflet_id)).toBe(original)
})

test('a candidate selected before pending cannot restore its line when the response is released late', async ({ page }) => {
  const catalogBytes = JSON.stringify(catalogFixture())
  const manifest = JSON.parse(readFileSync('public/data/catalog/manifest.json', 'utf8'))
  manifest.catalog_sha256 = createHash('sha256').update(catalogBytes).digest('hex')
  await page.route('**/data/catalog/manifest.json', route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(manifest) }))
  await page.route('**/data/catalog/catalog.json', route => route.fulfill({ contentType: 'application/json', body: catalogBytes }))
  let release!: () => void
  let requested!: () => void
  const requestStarted = new Promise<void>(resolve => { requested = resolve })
  const held = new Promise<void>(resolve => { release = resolve })
  let delivered!: () => void
  const responseDelivered = new Promise<void>(resolve => { delivered = resolve })
  await page.route('**/data/catalog/A3-1-candidate.geojson', async route => {
    requested()
    await held
    await route.fulfill({ contentType: 'application/json', body: readFileSync('public/data/catalog/A3-1-candidate.geojson', 'utf8') })
    delivered()
  })
  await page.goto('./')
  await selectMode(page, 'Explorar rutas')
  await requestStarted
  const map = page.locator('.leaflet-container')
  const original = await map.evaluate(element => (element as HTMLElement & { _leaflet_id: number })._leaflet_id)
  await page.getByRole('combobox', { name: 'Ruta histórica' }).fill('A1')
  await page.getByRole('combobox', { name: 'Ruta histórica' }).press('Enter')
  await expect(page.getByRole('status')).toContainText('A1-1: Pendiente')
  release()
  await responseDelivered
  await expect(page.locator('section[aria-labelledby="details-heading"]')).toContainText('A1-1')
  await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Centrar mapa' })).toBeEnabled()
  expect(await map.evaluate(element => (element as HTMLElement & { _leaflet_id: number })._leaflet_id)).toBe(original)
})

test('every shipped historical direction loads its real geometry into the persistent map', async ({ page }) => {
  test.setTimeout(90000)
  const catalog = JSON.parse(readFileSync('public/data/catalog/catalog.json', 'utf8'))
  expect(catalog.routes).toHaveLength(52)
  expect(catalog.routes.every((entry: { status: string }) => entry.status === 'candidate')).toBe(true)
  await page.goto('./')
  await selectMode(page, 'Explorar rutas')
  const map = page.locator('.leaflet-container')
  await expect(page.getByRole('status')).toContainText('A3-1 disponible')
  const original = await map.evaluate(element => (element as HTMLElement & { _leaflet_id: number })._leaflet_id)
  for (const entry of catalog.routes) {
    await page.getByRole('combobox', { name: 'Ruta histórica' }).fill(entry.route_code)
    await page.getByRole('combobox', { name: 'Ruta histórica' }).press('Enter')
    await page.getByRole('combobox', { name: 'Sentido del recorrido' }).fill(entry.id)
    await page.getByRole('combobox', { name: 'Sentido del recorrido' }).press('Enter')
    await expect(page.getByRole('status')).toContainText(`${entry.id} disponible`)
    await expect(page.locator('section[aria-labelledby="details-heading"]')).toContainText(entry.id)
    await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(1)
  }
  expect(await map.evaluate(element => (element as HTMLElement & { _leaflet_id: number })._leaflet_id)).toBe(original)
})

test('mobile menu motion respects keyboard and reduced motion', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile')
  await page.goto('./')
  const toggle = page.getByRole('button', { name: 'Menú de navegación' })
  const menu = page.locator('#menu-movil')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await toggle.click()
  await expect(menu).toBeVisible()
  await expect(menu).toHaveCSS('transition-duration', '0.16s, 0.16s')
  await toggle.click()
  await expect(menu).toBeHidden()

  await page.keyboard.press('Tab')
  await toggle.focus()
  await toggle.press('Enter')
  await expect(menu).toBeVisible()
  await expect(menu).toHaveCSS('transition-duration', '0s')
  await toggle.press('Escape')
  await expect(menu).toBeHidden()

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await toggle.click()
  await expect(menu).toBeVisible()
  await expect(menu).toHaveCSS('transition-duration', '0s')
})

test('switches language from the header menu at every width without crowding the header', async ({ page }) => {
  await page.goto('./')
  const trigger = page.getByRole('button', { name: 'Idioma: Español' })
  await expect(trigger).toBeVisible()
  await trigger.click()
  await expect(page.getByRole('menuitemradio')).toHaveText(['EN', 'ES', 'FR', 'PT'])
  await page.getByRole('menuitemradio', { name: 'Português' }).click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt')
  await expect(page.getByRole('button', { name: 'Idioma: Português' })).toHaveText('PT')
  await expect(page.getByRole('combobox', { name: 'Origem' })).toBeVisible()
  // Header controls stay inside the viewport and on one row.
  const header = await page.locator('header').boundingBox()
  const width = page.viewportSize()!.width
  for (const name of ['Idioma: Português', 'Mudar para o modo escuro']) {
    const box = await page.getByRole('button', { name }).boundingBox()
    expect(box!.x + box!.width).toBeLessThanOrEqual(width)
    expect(box!.y).toBeLessThan(header!.y + header!.height)
  }
  await page.reload()
  await expect(page.getByRole('button', { name: 'Idioma: Português' })).toBeVisible()
})


test('a catalog link survives reload and a favorite is removable after reopening', async ({ page }) => {
  await page.goto('./?ruta=B7-2')
  await expect(page.getByText('Recorrido B7-2 disponible')).toBeVisible()
  await page.getByRole('button', { name: 'Terminal', exact: true }).click()
  const filter = page.getByRole('combobox', { name: 'Ruta histórica' })
  await expect(filter).toHaveValue('Terminal')
  await expect(page.getByRole('option')).toHaveText(['A9', 'A11'])
  await filter.press('Escape')
  await page.getByRole('button', { name: 'Guardar en favoritos' }).click()
  const selector = page.getByRole('combobox', { name: 'Sentido del recorrido' })
  await selector.fill('B7-1')
  await selector.press('Enter')
  await expect(page).toHaveURL(/ruta=B7-1/)
  await page.goBack()
  await expect(page.getByText('Recorrido B7-2 disponible')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Recorrido B7-2 disponible')).toBeVisible()
  await page.getByText('Recorridos favoritos').click()
  await expect(page.getByRole('button', { name: /^B7-2 ·/ })).toBeVisible()
  await page.getByRole('button', { name: 'Quitar de favoritos' }).click()
  await expect(page.getByText('Recorridos favoritos')).toHaveCount(0)
})
