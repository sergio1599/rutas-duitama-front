import { selectMode } from './navigation'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { directOptions, mixedOptions } from '../src/test/journeyFixtures'
import { journey, test } from './network'

const screenshots = '.superpowers/sdd/2026-10-04-planificador-directo/screenshots'
const paths = (page: Page) => page.locator('.leaflet-overlay-pane path.planner-leg')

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
  await expect(results.getByRole('status')).toHaveText('2 alternativas disponibles')
  await expect(results).not.toContainText('La búsqueda fue limitada')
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
  await expect(results).not.toContainText('La búsqueda fue limitada')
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
  const recenter = page.getByRole('button', { name: 'Centrar mapa' })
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


test('a map gesture leaves endpoints unchanged until assigning a provisional point', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 375, height: 667 }, locale: 'es-CO', serviceWorkers: 'block' })
  await context.route('https://api.planner.test/**/places/reverse', route => route.fulfill({
    json: { schema_version: 1, label: 'Calle ejemplo', approximate: true },
  }))
  await context.route('https://tiles.a3.test/**', route => route.abort())
  try {
    const page = await context.newPage()
    await page.goto(baseURL!)
    const map = page.locator('.leaflet-container')
    const box = (await map.boundingBox())!
    await page.mouse.move(box.x + 100, box.y + 100)
    await page.mouse.down()
    await page.mouse.move(box.x + 140, box.y + 125, { steps: 6 })
    await page.mouse.up()
    const popup = page.locator('.planner-map-assign')
    await expect(popup).toHaveCount(0)
    await map.tap({ position: { x: 135, y: 100 } })
    await expect(popup).toBeVisible()
    await expect(page.getByRole('combobox', { name: 'Destino', exact: true })).toHaveValue('')
    await popup.getByRole('button', { name: 'Elegir destino en el mapa' }).tap()
    await expect(page.getByRole('combobox', { name: 'Destino', exact: true })).toHaveValue('Cerca de Calle ejemplo (aprox.)')
    await expect(popup).toHaveCount(0)

    for (const endpoint of ['origen', 'destino']) {
      await page.getByRole('button', { name: `Elegir ${endpoint} en el mapa`, exact: true }).tap()
      await expect(map.locator('svg[viewBox="0 0 32 32"]')).toBeVisible()
      await map.press('ArrowRight')
      await page.getByRole('button', { name: `Confirmar centro del mapa como ${endpoint}` }).tap()
      await expect(map.locator('svg[viewBox="0 0 32 32"]')).toHaveCount(0)
      await expect(popup).toHaveCount(0)
    }
  } finally {
    await context.close()
  }
})

test('editing at 375 x 667 preserves the endpoints and keeps search reachable', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await page.goto('./')
  await choosePlaces(page)
  await plan(page)
  await page.getByRole('button', { name: 'Ver mapa', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Ver alternativas', exact: true })).toContainText(/A1/)
  await page.getByRole('button', { name: 'Ver alternativas', exact: true }).click()
  await page.getByRole('button', { name: 'Editar búsqueda', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Origen', exact: true })).toHaveValue('Origen ejemplo')
  await expect(page.getByRole('combobox', { name: 'Destino', exact: true })).toHaveValue('Destino ejemplo')
  await expect(page.locator('.leaflet-container')).toBeHidden()
  await page.setViewportSize({ width: 375, height: 415 })
  const search = page.getByRole('button', { name: 'Buscar viajes', exact: true })
  await expect(search).toBeInViewport()
  await search.click()
  await expect(page.getByRole('region', { name: 'Resultados del viaje' })).toBeVisible()
})
