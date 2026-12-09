import { selectMode } from './navigation'
import { expect, test as base } from '@playwright/test'
import type { Page } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { DirectQuery, PlanResult } from '../src/planner/types'
import { directOptions, mixedOptions } from '../src/test/journeyFixtures'

const examples: { direct_request: DirectQuery; direct_responses: PlanResult[] } = JSON.parse(readFileSync('docs/contracts/direct-planner-v1/examples.json', 'utf8'))

const origin = examples.direct_request.origin
const destination = examples.direct_request.destination
const screenshots = '.superpowers/sdd/2026-10-04-planificador-directo/screenshots'
const paths = (page: Page) => page.locator('.leaflet-overlay-pane path.planner-leg')
const test = base.extend<{ isolatedNetwork: void }>({
  isolatedNetwork: [async ({ page, baseURL }, use) => {
    const unexpected: string[] = []
    await page.route('**/*', async route => {
      const url = new URL(route.request().url())
      if (url.origin === new URL(baseURL!).origin) return route.continue()
      if (url.origin === 'https://tiles.a3.test') return route.fulfill({ path: resolve('e2e/fixtures/tile.png'), contentType: 'image/png' })
      if (url.origin === 'https://api.planner.test') {
        if (url.pathname.endsWith('/places/search')) {
          const query = route.request().postDataJSON().query
          return route.fulfill({ json: { schema_version: 1, places: [{ id: query, label: query, point: query === 'Origen ejemplo' ? origin : destination }] } })
        }
        if (url.pathname.endsWith('/places/reverse')) return route.fulfill({ json: {schema_version:1,label:null,approximate:true} })
        if (url.pathname.endsWith('/journeys/options')) return route.fulfill({ json: directOptions(journey(route.request().postDataJSON())) })
      }
      unexpected.push(url.href)
      return route.abort('blockedbyclient')
    })
    await use(undefined)
    expect(unexpected).toEqual([])
  }, { auto: true }],
})

function journey(query = examples.direct_request, gaps = false) {
  const result = structuredClone(examples.direct_responses[0])
  const a = result.alternatives[0]
  // Visible walks with intentional, unverified inner gaps and query snapping.
  const boarding = { lat: 5.8263, lon: -73.034 }
  const alighting = { lat: 5.8267, lon: -73.034 }
  a.boarding.position.point = boarding
  a.alighting.position.point = alighting
  a.boarding.walking_endpoint = { ...boarding, lon: boarding.lon + (gaps ? 0.00008 : 0) }
  a.alighting.walking_endpoint = { ...alighting, lon: alighting.lon + (gaps ? 0.00008 : 0) }
  a.boarding.gap_m = a.alighting.gap_m = gaps ? 8.8 : 0
  a.legs[0].distance_m = 40
  a.legs[2].distance_m = 40
  a.legs[0].geometry.coordinates = [[query.origin.lon, query.origin.lat + (gaps ? 0.00004 : 0)], [a.boarding.walking_endpoint.lon, a.boarding.walking_endpoint.lat]]
  a.legs[1].geometry.coordinates = [[boarding.lon, boarding.lat], [alighting.lon, alighting.lat]]
  a.legs[2].geometry.coordinates = [[a.alighting.walking_endpoint.lon, a.alighting.walking_endpoint.lat], [query.destination.lon, query.destination.lat + (gaps ? 0.00004 : 0)]]
  return result
}

async function start(page: Page) {
  await page.goto('./')
  await selectMode(page, 'Explorar rutas')
  await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(1)
  await page.locator('.leaflet-container').evaluate(element => { (window as unknown as { originalMap: Element }).originalMap = element })
  await selectMode(page, 'Planear viaje')
}

async function choosePlaces(page: Page) {
  for (const label of ['Origen', 'Destino']) {
    await page.getByRole('combobox', { name: label, exact: true }).fill(`${label} ejemplo`)
    await page.getByRole('option', { name: `${label} ejemplo`, exact: true }).click()
  }
}

async function plan(page: Page) {
  await page.getByRole('button', { name: 'Buscar viajes', exact: true }).click()
  await expect(paths(page)).toHaveCount(3)
}

async function stableMap(page: Page) {
  await expect(page.locator('.leaflet-container')).toHaveCount(1)
  expect(await page.locator('.leaflet-container').evaluate(element => element === (window as unknown as { originalMap: Element }).originalMap)).toBe(true)
}

test('keyboard_selection_places_a_marker', async ({page}, info) => {
  await start(page)
  const input=page.getByRole('combobox',{name:'Origen',exact:true})
  await input.fill('Origen ejemplo')
  await expect(page.getByRole('option',{name:'Origen ejemplo',exact:true})).toBeVisible()
  mkdirSync(screenshots,{recursive:true})
  await page.screenshot({path:`${screenshots}/${info.project.name}-suggestions.png`,fullPage:true})
  await input.press('ArrowDown')
  await input.press('Enter')
  await expect(page.getByRole('button',{name:'Buscar viajes',exact:true})).toBeDisabled()
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(1)
})

test('suggestion_selection_to_three_legs', async ({ page }, info) => {
  await start(page)
  await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(0)
  await choosePlaces(page)
  await plan(page)
  await stableMap(page)
  await expect(paths(page).nth(0)).toHaveAttribute('stroke-dasharray', '7 7')
  await expect(paths(page).nth(1)).not.toHaveAttribute('stroke-dasharray')
  await expect(paths(page).nth(2)).toHaveAttribute('stroke-dasharray', '7 7')
  await expect(paths(page).nth(1)).toHaveAttribute('stroke', '#0f766e')
  const results = page.getByRole('region', { name: 'Resultados del viaje' })
  await expect(results.getByRole('list', { name: 'Tramos en orden' }).getByRole('listitem')).toHaveText([/Caminata de entrada.*40 m/, /Buseta A1.*120 m/, /Caminata de salida.*40 m/])
  await expect(results.getByRole('list', { name: 'Tramos en orden' })).toBeVisible()
  await expect(results).toContainText('Tundama')
  await expect(results).not.toContainText(/minutos|más rápida|hora de llegada/i)
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(4)
  await expect(page.getByRole('button', { name: 'Abordaje sugerido', exact: true })).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Descenso sugerido', exact: true })).toHaveCount(1)
  await page.locator('.leaflet-container').scrollIntoViewIfNeeded()
  mkdirSync(screenshots, { recursive: true })
  await page.screenshot({ path: `${screenshots}/${info.project.name}-journey.png`, fullPage: true })
  await page.getByRole('button', { name: 'Editar búsqueda' }).click()
  await page.getByRole('combobox', { name: 'Origen', exact: true }).fill('Origen editado')
  await expect(paths(page)).toHaveCount(0)
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(1)
  await selectMode(page, 'Explorar rutas')
  await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(1)
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(0)
  await stableMap(page)
})

test('map_pick_and_interchange', async ({ page }) => {
  await start(page)
  for (const endpoint of ['origen', 'destino']) {
    await page.getByRole('button', { name: `Elegir ${endpoint} en el mapa`, exact: true }).click()
    await page.locator('.leaflet-container').click({ position: { x: endpoint === 'origen' ? 110 : 180, y: 120 } })
  }
  const before = await page.getByRole('combobox', { name: 'Origen', exact: true }).inputValue()
  const other = await page.getByRole('combobox', { name: 'Destino', exact: true }).inputValue()
  expect(before).toBe('Punto seleccionado')
  expect(other).toBe('Punto seleccionado')
  await page.getByRole('button', { name: 'Intercambiar origen y destino' }).click()
  await expect(page.getByRole('combobox', { name: 'Destino', exact: true })).toHaveValue(before)
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(2)
  await plan(page)
  await stableMap(page)
})

test('selecting an option with a transfer draws distinct bus legs and shows both transfer stops', async ({ page }) => {
  const mixed = mixedOptions(journey())
  await page.route('**/api/v1/journeys/options', route => route.fulfill({
    json: { ...mixed, alternatives: [...mixed.alternatives].reverse(), search_limited: true },
  }))
  await start(page)
  await choosePlaces(page)
  await page.getByRole('button', { name: 'Buscar viajes', exact: true }).click()
  const results = page.getByRole('region', { name: 'Resultados del viaje' })
  const directList = results.getByRole('list', { name: 'Viajes directos' })
  const transferList = results.getByRole('list', { name: 'Con transbordo' })
  const transfer = transferList.getByRole('button', { name: /Ruta A1.*Ruta A2/ })
  const direct = directList.getByRole('button', { name: /^Ruta A1 · [^·]+ · sentido 1$/ })
  await expect(results.getByRole('list').first()).toHaveAccessibleName('Viajes directos')
  await expect(transfer).toBeVisible()
  const title = results.getByRole('heading', { name: 'Alternativas de viaje' })
  const total = results.getByRole('status').filter({ hasText: '2 alternativas disponibles' })
  const notice = results.getByText('La búsqueda fue limitada; puede haber otras alternativas.')
  await expect(notice).toBeVisible()
  const [titleBox, totalBox, noticeBox] = await Promise.all([title.boundingBox(), total.boundingBox(), notice.boundingBox()])
  expect(noticeBox!.y).toBeGreaterThanOrEqual(Math.max(titleBox!.y + titleBox!.height, totalBox!.y + totalBox!.height))
  await expect(direct).toHaveAttribute('aria-pressed', 'true')
  await expect(paths(page)).toHaveCount(3)
  await transfer.click()
  const showAlternatives = page.getByRole('button', { name: 'Ver alternativas' })
  if (await showAlternatives.isVisible()) await showAlternatives.click()
  await expect(transfer).toHaveAttribute('aria-pressed', 'true')
  await expect(transfer).toHaveAttribute('aria-expanded', 'true')
  await expect(transfer.locator('..').getByRole('list', { name: 'Tramos en orden' })).toBeVisible()
  await expect(results.getByRole('list', { name: 'Tramos en orden' }).getByRole('listitem').nth(2)).toHaveText(/Transbordo a pie.*8 m/)
  await expect(paths(page)).toHaveCount(5)
  for (const index of [0, 2, 4]) await expect(paths(page).nth(index)).toHaveAttribute('stroke-dasharray', '7 7')
  await expect(paths(page).nth(1)).not.toHaveAttribute('stroke-dasharray')
  await expect(paths(page).nth(3)).not.toHaveAttribute('stroke-dasharray')
  await expect(paths(page).nth(3)).not.toHaveAttribute('stroke', (await paths(page).nth(1).getAttribute('stroke'))!)
  const dropOff = page.getByRole('button', { name: 'Descenso para transbordar de la ruta A1' })
  const pickup = page.getByRole('button', { name: 'Abordaje de transbordo en la ruta A2' })
  await dropOff.focus()
  await expect(dropOff).toBeFocused()
  await pickup.focus()
  await expect(pickup).toBeFocused()
  await direct.click()
  if (await showAlternatives.isVisible()) await showAlternatives.click()
  await expect(paths(page)).toHaveCount(3)
  await expect(dropOff).toHaveCount(0)
  await page.locator('.leaflet-control-zoom-out').click()
  await expect(direct).toHaveAttribute('aria-expanded', 'false')
  await transfer.click()
  await expect(paths(page)).toHaveCount(5)
  if (await showAlternatives.isVisible()) await showAlternatives.click()
  await page.getByRole('button', { name: 'Editar búsqueda' }).click()
  await page.getByRole('combobox', { name: 'Origen', exact: true }).fill('Origen editado')
  await expect(paths(page)).toHaveCount(0)
  await expect(pickup).toHaveCount(0)
  await stableMap(page)
})

test('geolocation_denied', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition: (_success: unknown, error: (e: unknown) => void) => error({ code: 1 }) } }))
  await start(page)
  await page.getByRole('button', { name: 'Usar mi ubicación como origen' }).click()
  await expect(page.getByText('No se pudo obtener tu ubicación.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Buscar viajes', exact: true })).toBeDisabled()
  await expect(paths(page)).toHaveCount(0)
  await choosePlaces(page)
  await plan(page)
})

test('stale_response_no_layers', async ({ page }) => {
  // Transport ignores signal, but still uses real HTTP; exercise the hook's own guard.
  await page.addInitScript(() => { const fetch = window.fetch.bind(window); window.fetch = (input, init) => fetch(input, { ...init, signal: undefined }) })
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  let started!: () => void
  const requested = new Promise<void>(resolve => { started = resolve })
  let delivered!: () => void
  const completed = new Promise<void>(resolve => { delivered = resolve })
  await page.route('**/api/v1/journeys/options', async route => { started(); await held; await route.fulfill({ json: mixedOptions(journey()) }); delivered() })
  await start(page)
  await choosePlaces(page)
  await page.getByRole('button', { name: 'Buscar viajes', exact: true }).click()
  await requested
  await page.getByRole('button', { name: 'Cancelar búsqueda' }).click()
  await page.getByRole('combobox', { name: 'Origen', exact: true }).fill('Cambio B')
  await page.getByRole('combobox', { name: 'Origen', exact: true }).fill('Origen ejemplo')
  release()
  await completed
  await expect(page.locator('#alternativas')).toContainText('Elige el origen y el destino')
  await expect(paths(page)).toHaveCount(0)
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(1)
  await stableMap(page)
})

test('api_failure_explorer_still_works', async ({ page }) => {
  await page.route('**/api/v1/journeys/options', route => route.fulfill({ status: 503, json: { message: 'secret key private address' } }))
  await start(page)
  await choosePlaces(page)
  await page.getByRole('button', { name: 'Buscar viajes', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Resultados del viaje' })).toContainText('Proveedor no disponible')
  await expect(page.locator('body')).not.toContainText('secret key')
  await expect(paths(page)).toHaveCount(0)
  await selectMode(page, 'Explorar rutas')
  await page.getByRole('combobox', { name: 'Sentido del recorrido' }).fill('A3-2')
  await page.getByRole('combobox', { name: 'Sentido del recorrido' }).press('Enter')
  const openDetails = page.getByRole('button', { name: 'Detalle del recorrido' })
  if (await page.getByRole('button', { name: 'Menú de navegación' }).isVisible()) await openDetails.click()
  await expect(page.getByRole('region', { name: 'Detalle del recorrido' })).toContainText('A3-2')
  await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(1)
  await stableMap(page)
})

test('unknown_access_gaps_not_drawn_as_walk', async ({ page }) => {
  await page.route('**/api/v1/journeys/options', route => {
    const result = journey(route.request().postDataJSON(), true)
    result.search_limited = result.provider_incomplete = true
    return route.fulfill({ json: directOptions(result) })
  })
  await start(page)
  await choosePlaces(page)
  await plan(page)
  await expect(page.locator('.leaflet-overlay-pane path')).toHaveCount(3)
  const results = page.getByRole('region', { name: 'Resultados del viaje' })
  await expect(results).toContainText('8.8 m')
  await expect(results).not.toContainText(/latitud|longitud/i)
  await expect(page.getByRole('button', { name: 'Abordaje sugerido', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Descenso sugerido', exact: true })).toBeVisible()
  await expect(page.locator('.leaflet-marker-icon')).toHaveCount(4)
  await expect(results).toContainText('acceso y parada sin confirmar')
  await expect(results).toContainText('La distancia mostrada corresponde al tramo dibujado en el mapa')
  await expect(results).toContainText('La búsqueda fue limitada')
  await expect(results).toContainText('no pudo comprobar todas las caminatas')
  // Independent SVG endpoint check: no drawn connector closes either gap.
  const ends = await paths(page).evaluateAll(elements => elements.map(element => { const values = element.getAttribute('d')!.match(/-?\d+(?:\.\d+)?/g)!.map(Number); return [values.slice(0, 2), values.slice(-2)] }))
  expect(ends[0][1]).not.toEqual(ends[1][0])
  expect(ends[1][1]).not.toEqual(ends[2][0])
})

test('keyboard_journey_and_catalog', async ({ page }) => {
  await start(page)
  await choosePlaces(page)
  const pick = page.getByRole('button', { name: 'Elegir origen en el mapa', exact: true })
  await pick.focus()
  await pick.press('Enter')
  await page.locator('.leaflet-container').focus()
  await page.locator('.leaflet-container').press('ArrowRight')
  await page.getByRole('button', { name: 'Confirmar centro del mapa como origen' }).focus()
  await page.getByRole('button', { name: 'Confirmar centro del mapa como origen' }).press('Enter')
  await plan(page)
  const alternative = page.getByRole('button', { name: /^Ruta A1 · [^·]+ · sentido 1$/ })
  await alternative.focus()
  await alternative.press('Enter')
  await expect(alternative).toHaveAttribute('aria-pressed', 'true')
  const recenter = page.getByRole('button', { name: /^(Centrar mapa|Ver viaje completo)$/ })
  await recenter.press('Enter')
  await selectMode(page, 'Explorar rutas', true)
  await page.getByRole('combobox', { name: 'Sentido del recorrido' }).focus()
  await page.getByRole('combobox', { name: 'Sentido del recorrido' }).fill('A3-2')
  await page.getByRole('combobox', { name: 'Sentido del recorrido' }).press('ArrowDown')
  await page.getByRole('combobox', { name: 'Sentido del recorrido' }).press('Enter')
  await expect(page.getByRole('combobox', { name: 'Sentido del recorrido' })).toHaveValue(/^A3-2 ·/)
  await stableMap(page)
})

test('keeps search editable until alternatives exist and reopens it with both places', async ({ page }) => {
  await page.route('**/api/v1/journeys/options', route => route.fulfill({ json: {
    ...directOptions(journey()), outcome: 'no_journey', alternatives: [],
  } }))
  await start(page)
  await choosePlaces(page)
  await page.getByRole('button', { name: 'Buscar viajes' }).click()
  await expect(page.getByText(/No se encontró un viaje/)).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Origen', exact: true })).toBeVisible()

  await page.route('**/api/v1/journeys/options', route => route.fulfill({ json: mixedOptions(journey()) }))
  await page.getByRole('button', { name: 'Buscar viajes' }).click()
  await expect(page.getByRole('combobox', { name: 'Origen', exact: true })).toBeHidden()
  await page.getByRole('button', { name: 'Editar búsqueda' }).click()
  await expect(page.getByRole('combobox', { name: 'Origen', exact: true })).toHaveValue('Origen ejemplo')
  await expect(page.getByRole('combobox', { name: 'Destino', exact: true })).toHaveValue('Destino ejemplo')
  await expect(paths(page)).toHaveCount(3)
  await stableMap(page)
})
test('shows a compact journey with themed Leaflet controls at narrow widths', async ({ page }, info) => {
  const mobile = info.project.name === 'mobile'
  await page.emulateMedia({ colorScheme: mobile ? 'dark' : 'light' })
  await page.route('**/api/v1/journeys/options', route => route.fulfill({ json: mixedOptions(journey()) }))
  await page.goto('./')
  await expect(page.getByRole('combobox', { name: 'Origen', exact: true })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', mobile ? 'dark' : 'light')
  if (mobile) {
    await page.setViewportSize({ width: 320, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    await page.setViewportSize({ width: 390, height: 844 })
  }
  await choosePlaces(page)
  await page.getByRole('button', { name: 'Buscar viajes' }).click()
  const results = page.getByRole('region', { name: 'Resultados del viaje' })
  await expect(results).toContainText('80 m a pie')
  await expect(results).toContainText('62 m a pie')
  await results.getByRole('button', { name: /Ruta A1.*Ruta A2/ }).click()
  await expect(paths(page)).toHaveCount(5)
  await expect(paths(page).nth(1)).toHaveCSS('stroke', mobile ? 'rgb(215, 233, 255)' : 'rgb(32, 69, 137)')
  await expect(page.locator('.leaflet-control-zoom-out')).toHaveCSS('background-color', mobile ? 'rgb(20, 30, 47)' : 'rgb(255, 255, 255)')
  if (mobile) {
    await expect(page.locator('.leaflet-container')).toBeInViewport()
    await expect(results.getByRole('button', { name: /Ruta A1.*Ruta A2/ })).toHaveAttribute('aria-expanded', 'true')
    await page.setViewportSize({ width: 320, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    await page.setViewportSize({ width: 390, height: 844 })
  }
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect(page.locator('.leaflet-tile-loaded').first()).toBeVisible()
  mkdirSync(screenshots, { recursive: true })
  await page.screenshot({ path: `${screenshots}/refresh-${mobile ? 'mobile-dark' : 'desktop-light'}.png`, fullPage: true })
})
