import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { directOptions } from '../src/test/journeyFixtures'
import { apiRequests, examples, journey, recordApiRequest, test } from './network'

const screenshots = '.superpowers/sdd/2026-12-10-ubicacion-en-vivo/screenshots'
const M_PER_DEG = 111195
const ORIGIN = examples.direct_request.origin
// A straight line north inside the coverage: walk 100 m, bus 600 m, walk 100 m.
const north = (meters: number) => ({ lat: ORIGIN.lat + meters / M_PER_DEG, lon: ORIGIN.lon })
const A = north(100)
const B = north(700)
const DESTINATION = north(800)
const line = (...points: { lat: number; lon: number }[]): [number, number][] => points.map(p => [p.lon, p.lat])

// Walk 100 m, bus 600 m, then a final walk to `destination` (B itself for a 0 m walk, as the planner returns).
function straightJourney(destination: { lat: number; lon: number }) {
  const result = journey()
  const a = result.alternatives[0]
  a.boarding.position.point = A
  a.boarding.walking_endpoint = A
  a.alighting.position.point = B
  a.alighting.walking_endpoint = B
  a.alighting.position.distance_m = a.boarding.position.distance_m + 600
  a.boarding.gap_m = a.alighting.gap_m = 0
  a.legs[0].distance_m = 100
  a.legs[1].distance_m = 600
  a.legs[2].distance_m = Math.round((destination.lat - B.lat) * M_PER_DEG)
  a.legs[0].geometry.coordinates = line(ORIGIN, A)
  a.legs[1].geometry.coordinates = line(A, B)
  a.legs[2].geometry.coordinates = line(B, destination)
  return result
}

async function plan(page: Page, destination = DESTINATION) {
  // The search endpoints are the straight line's ends, so the planner accepts its geometry.
  await page.route('**/api/v1/places/search', route => {
    recordApiRequest(route)
    const query = route.request().postDataJSON().query
    return route.fulfill({ json: { schema_version: 1, places: [{ id: query, label: query, point: query === 'Origen ejemplo' ? ORIGIN : destination }] } })
  })
  await page.route('**/api/v1/journeys/options', route => {
    recordApiRequest(route)
    return route.fulfill({ json: directOptions(straightJourney(destination)) })
  })
  await page.goto('./')
  for (const label of ['Origen', 'Destino']) {
    await page.getByRole('combobox', { name: label, exact: true }).fill(`${label} ejemplo`)
    await page.getByRole('option', { name: `${label} ejemplo`, exact: true }).click()
  }
  await page.getByRole('button', { name: 'Buscar viajes', exact: true }).click()
  await expect(page.locator('.leaflet-overlay-pane path.planner-leg')).toHaveCount(3)
}

// Waits until no Leaflet pan or zoom animation is running and the map pane has stopped moving.
async function mapSettled(page: Page) {
  await page.waitForFunction(() => new Promise<boolean>(resolve => {
    const pane = document.querySelector<HTMLElement>('.leaflet-map-pane')
    const container = document.querySelector('.leaflet-container')
    const before = pane?.style.transform
    setTimeout(() => resolve(!!pane && pane.style.transform === before && !container?.matches('.leaflet-zoom-anim, .leaflet-pan-anim')
      && !document.querySelector('.leaflet-zoom-anim, .leaflet-pan-anim')), 400)
  }), undefined, { polling: 100 })
}

const bar = (page: Page) => page.getByRole('region', { name: 'Viaje en curso' })
const dot = (page: Page) => page.locator('.live-location-dot')

test.describe('with location permission', () => {
  test.use({ permissions: ['geolocation'], geolocation: { latitude: ORIGIN.lat, longitude: ORIGIN.lon, accuracy: 10 } })

  test('live_dot_and_full_trip', async ({ page, context }, info) => {
    const at = (p: { lat: number; lon: number }) => context.setGeolocation({ latitude: p.lat, longitude: p.lon, accuracy: 10 })
    await plan(page)
    await expect(dot(page)).toHaveCount(1)
    await page.getByRole('button', { name: 'Iniciar viaje' }).first().click()
    await expect(bar(page)).toBeVisible()
    await expect(bar(page)).toContainText('Camina hasta A')

    await at(A)
    await expect(bar(page)).toContainText('Espera la buseta A1 en A')

    await at(north(400)) // 300 m along the bus leg
    await expect(bar(page)).toContainText(/En la buseta · Ruta A1, sentido 1/)
    await expect(bar(page)).toContainText(/Faltan ~\d+ m/)
    await expect(bar(page)).toContainText('para bajarte en B (punto sugerido)')

    mkdirSync(screenshots, { recursive: true })
    await mapSettled(page)
    await page.screenshot({ path: `${screenshots}/trip-bar-${info.project.name}.png` })

    await at(north(680)) // 20 m before B: the engine has left the bus leg, the rider still has to get off.
    await expect(bar(page)).toContainText('Bájate aquí (B)')
    await expect(bar(page)).toContainText('En la buseta · Ruta A1, sentido 1')
    await expect(bar(page)).toContainText('Punto sugerido · luego camina a tu destino')
    await expect(bar(page)).not.toContainText('para bajarte en B')
    await at(north(710)) // past B, on the final walk
    await expect(bar(page)).toContainText('Camina a tu destino')
    await expect(bar(page)).toContainText('Faltan ~90 m')
    await at(DESTINATION)
    await expect(bar(page)).toContainText('Llegaste a tu destino')

    await page.getByRole('button', { name: 'Finalizar viaje' }).click()
    await expect(bar(page)).toHaveCount(0)
    const selected = page.locator('#alternativas').getByRole('button', { name: /^Ruta A1/, pressed: true })
    await expect(selected).toBeVisible()
    await expect(selected).toBeFocused()
    await expect(dot(page)).toHaveCount(1)
  })

  test('zero_metre_final_walk_gets_off_then_arrives', async ({ page, context }, info) => {
    const at = (p: { lat: number; lon: number }) => context.setGeolocation({ latitude: p.lat, longitude: p.lon, accuracy: 10 })
    await plan(page, B)
    await page.getByRole('button', { name: 'Iniciar viaje' }).first().click()
    await expect(bar(page)).toBeVisible()
    await at(A)
    await expect(bar(page)).toContainText('Espera la buseta A1 en A')
    await at(north(400))
    await expect(bar(page)).toContainText(/En la buseta · Ruta A1, sentido 1/)
    await at(north(680)) // 20 m before B, which is also the destination
    await expect(bar(page)).toContainText('Bájate aquí (B)')
    await expect(bar(page)).not.toContainText('Llegaste')
    // The strip stays on the bus being left, like the stage text.
    await expect(bar(page).getByRole('list', { name: 'Etapa 2 de 3' }).getByRole('listitem').nth(1)).toHaveAttribute('data-state', 'current')
    mkdirSync(screenshots, { recursive: true })
    await mapSettled(page)
    // The rider stands on the B pin: the dot is stacked above every pin.
    const stacking = await page.evaluate(() => {
      const icons = [...document.querySelectorAll<HTMLElement>('.leaflet-marker-pane .leaflet-marker-icon')]
      const z = (el: HTMLElement) => Number(el.style.zIndex)
      const dotIcon = icons.find(el => el.classList.contains('live-location-dot'))!
      return { dot: z(dotIcon), pins: icons.filter(el => el !== dotIcon).map(z) }
    })
    expect(stacking.pins.length).toBeGreaterThanOrEqual(2)
    for (const pin of stacking.pins) expect(stacking.dot).toBeGreaterThan(pin)
    await page.screenshot({ path: `${screenshots}/get-off-${info.project.name}.png` })
    await at(B)
    await expect(bar(page)).toContainText('Llegaste a tu destino')
  })

  test('one_start_button_per_width_and_one_row_on_phones', async ({ page }, info) => {
    await plan(page)
    const results = page.locator('#alternativas')
    // Phones start from the sheet row only (the card's own button is hidden); desktop has no sheet row.
    await expect(results.getByRole('button', { name: 'Iniciar viaje' })).toHaveCount(1)
    await expect(results.getByRole('button', { name: 'Iniciar viaje' })).toBeVisible()
    test.skip(info.project.name !== 'mobile', 'the sheet row is phone-only')
    await page.setViewportSize({ width: 320, height: 640 })
    const row = async (names: string[]) => {
      const boxes = await Promise.all(names.map(name => results.getByRole('button', { name, exact: true }).first().boundingBox()))
      const [edit, map, start] = boxes.map(b => b!)
      for (const action of [edit, map]) {
        expect(action.width).toBeGreaterThanOrEqual(44)
        expect(action.height).toBeGreaterThanOrEqual(44)
      }
      expect(start.height).toBeGreaterThanOrEqual(44)
      // One row, inside the screen, the start button taking the rest of it.
      for (const b of [map, start]) expect(Math.abs(b.y + b.height / 2 - (edit.y + edit.height / 2))).toBeLessThan(1)
      expect(start.x).toBeGreaterThan(map.x + map.width)
      expect(start.x + start.width).toBeLessThanOrEqual(320)
      expect(start.width).toBeGreaterThanOrEqual(72)
    }
    await row(['Editar búsqueda', 'Ver mapa', 'Iniciar viaje'])
    await page.getByRole('button', { name: 'Idioma: Español' }).click()
    await page.getByRole('menuitemradio', { name: 'Français' }).click()
    await row(['Modifier la recherche', 'Voir la carte', 'Démarrer le trajet'])
  })

  test('trip_bar_is_in_view_on_tall_phones', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'The bar is a bottom sheet only on phones')
    await page.setViewportSize({ width: 440, height: 956 }) // iPhone Pro Max
    await plan(page)
    await page.getByRole('button', { name: 'Iniciar viaje' }).first().click()
    await expect(bar(page)).toBeFocused()
    // Focusing the bar while it slides in must not scroll its panel: Safari keeps that offset and the bar stays hidden.
    const scrolls = await page.evaluate(() => new Promise<number[]>(resolve => {
      const panel = document.getElementById('viaje')!.parentElement!
      const seen: number[] = []
      const sample = () => { seen.push(panel.scrollTop); if (seen.length < 20) requestAnimationFrame(sample); else resolve(seen) }
      sample()
    }))
    expect(Math.max(...scrolls)).toBe(0)
  })

  test('trip_bar_slide_leaves_nothing_to_scroll_around_it', async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'The bar is a bottom sheet only on phones')
    await page.setViewportSize({ width: 440, height: 956 }) // iPhone Pro Max
    await plan(page)
    await page.getByRole('button', { name: 'Iniciar viaje' }).first().click()
    // While the bar slides in it hangs below its panel. If that overhang becomes scrollable space,
    // Safari keeps it after the slide and a swipe moves the bar out of view.
    const overhang = await page.evaluate(() => new Promise<string[]>(resolve => {
      const bar = document.getElementById('viaje')!
      const seen: string[] = []
      let frames = 0
      const sample = () => {
        for (let el = bar.parentElement; el; el = el.parentElement) {
          const { overflowY } = getComputedStyle(el)
          if ((overflowY === 'auto' || overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 1)
            seen.push(`${el.className} ${el.scrollHeight}>${el.clientHeight}`)
        }
        if (++frames < 20) requestAnimationFrame(sample); else resolve(seen)
      }
      sample()
    }))
    expect(overhang).toEqual([])
  })

  test('no_location_requests_leave_the_device', async ({ page, context }) => {
    await plan(page)
    const before = apiRequests.length
    // The recorder sees the overridden endpoints too, so a leak to them would show up below.
    expect(apiRequests.map(r => new URL(r.url).pathname.split('/').pop())).toEqual(expect.arrayContaining(['search', 'options']))
    await page.getByRole('button', { name: 'Iniciar viaje' }).first().click()
    await expect(bar(page)).toBeVisible()
    for (const p of [A, north(400), B, DESTINATION]) {
      await context.setGeolocation({ latitude: p.lat, longitude: p.lon, accuracy: 10 })
      await page.waitForTimeout(150)
    }
    await expect(bar(page)).toContainText('Llegaste a tu destino')
    await page.getByRole('button', { name: 'Finalizar viaje' }).click()
    await expect(bar(page)).toHaveCount(0)
    expect(apiRequests.slice(before)).toEqual([])
    // Due-north line: compare latitudes numerically (full-precision leaks never match a rounded string).
    // The destination is skipped because it is the searched place.
    const sent = apiRequests.flatMap(r => `${r.url} ${r.body ?? ''}`.match(/-?\d+\.\d+/g) ?? []).map(Number)
    for (const fix of [A, north(400), B]) expect(sent.filter(n => Math.abs(n - fix.lat) < 1e-5)).toEqual([])
    const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]))
    expect(stored).not.toContain(String(A.lat).slice(0, 8))
    // The isolatedNetwork fixture also fails the test on any request outside the allowed origins.
  })
})

test.describe('without location permission', () => {
  test.use({ permissions: [] })

  test('location_denied_keeps_app_working', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => true })
      const query = navigator.permissions.query.bind(navigator.permissions)
      navigator.permissions.query = descriptor => descriptor.name === 'geolocation'
        ? Promise.resolve({ state: 'denied' } as PermissionStatus)
        : query(descriptor)
    })
    await plan(page)
    await expect(dot(page)).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^Ubicación bloqueada/ })).toBeVisible()
    await expect(page.locator('.leaflet-container')).toHaveCount(1)
    await expect(page.locator('.leaflet-overlay-pane path.planner-leg')).toHaveCount(3)
  })
})
