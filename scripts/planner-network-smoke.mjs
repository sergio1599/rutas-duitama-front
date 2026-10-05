// Explicit integration check: product client/hook/browser -> actual HTTP API.
// Injected mode requires backend tests.api.fixture_server on 8001 and preview 4178.
import { chromium } from '@playwright/test'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const injected = process.argv.includes('--injected')
const api = injected ? 'http://127.0.0.1:8001' : 'http://127.0.0.1:8000'
const browser = await chromium.launch()
const page = await browser.newPage()
const summary = { mode: injected ? 'test-only injected providers' : 'real API and providers', statuses: [] }
try {
  if (injected) {
    await page.route('http://127.0.0.1:8000/api/v1/**', route => route.continue({url: route.request().url().replace(':8000/', ':8001/')}))
    await page.route('https://tile.openstreetmap.org/**', route => route.fulfill({path: 'e2e/fixtures/tile.png', contentType: 'image/png'}))
  }
  page.on('response', response => {
    if (response.url().includes('/api/v1/')) summary.statuses.push(response.status())
  })
  await page.goto('http://127.0.0.1:4178/')
  const health = await page.evaluate(async url => {
    const response = await fetch(`${url}/api/v1/health`)
    return {status: response.status, providers: (await response.json()).providers}
  }, api)
  assert.equal(health.status, 200)
  summary.health = health
  await page.getByRole('button', {name: 'Planear viaje', exact: true}).click()
  if (injected) {
    for (const endpoint of ['Origen', 'Destino']) {
      await page.getByRole('textbox', {name: endpoint, exact: true}).fill(`${endpoint} público`)
      await page.getByRole('button', {name: `Buscar ${endpoint.toLowerCase()}`, exact: true}).click()
      await page.getByRole('button', {name: `Confirmar ${endpoint} público`, exact: true}).click()
    }
  } else {
    // Search uses the real client/hook; labels and coordinates are never logged.
    await page.getByRole('textbox', {name: 'Origen', exact: true}).fill('Parque principal Duitama')
    await page.getByRole('button', {name: 'Buscar origen', exact: true}).click()
    await page.locator('form').first().getByRole('button', {name: /^Confirmar /}).first().waitFor()
    summary.placesVisible = await page.locator('form').first().getByRole('button', {name: /^Confirmar /}).count()
    // Public historical reference, selected through the actual geolocation UI
    // and swap UI. Simulated geolocation supplies public references only; provider responses are untouched.
    const catalog = JSON.parse(readFileSync('public/data/catalog/A3-1-candidate.geojson', 'utf8'))
    const points = catalog.features[0].geometry.coordinates
    const index = points.reduce((best, p, i) => Math.hypot(p[0]+73.0347,p[1]-5.8285) < Math.hypot(points[best][0]+73.0347,points[best][1]-5.8285) ? i : best, 0)
    const origin = points[index]
    const destination = points.slice(index+1).find(p => Math.hypot((p[0]-origin[0])*110000,(p[1]-origin[1])*111195)>=100)
    await page.evaluate(point => Object.defineProperty(navigator, 'geolocation', {configurable: true, value: {getCurrentPosition: callback => callback({coords: {latitude: point[1], longitude: point[0]}})}}), origin)
    await page.getByRole('button', {name: 'Usar mi ubicación como origen', exact: true}).click()
    await page.getByRole('button', {name: 'Intercambiar origen y destino', exact: true}).click()
    await page.evaluate(point => Object.defineProperty(navigator, 'geolocation', {configurable: true, value: {getCurrentPosition: callback => callback({coords: {latitude: point[1], longitude: point[0]}})}}), destination)
    await page.getByRole('button', {name: 'Usar mi ubicación como origen', exact: true}).click()
    await page.getByRole('button', {name: 'Intercambiar origen y destino', exact: true}).click()
    await page.getByLabel('Caminata máxima por extremo').selectOption('300')
  }
  const pending = page.waitForResponse(response => response.url().includes('/journeys/direct'), {timeout: 35000})
  await page.getByRole('button', {name: 'Buscar viaje directo', exact: true}).click()
  const response = await pending
  summary.directStatus = response.status()
  const body = await response.json()
  summary.outcome = body.outcome ?? body.code
  summary.alternativeCount = body.alternatives?.length ?? 0
  if (body.outcome === 'ready') {
    await page.locator('.leaflet-overlay-pane path.planner-leg').first().waitFor({state: 'attached'})
    summary.drawnLegs = await page.locator('.leaflet-overlay-pane path.planner-leg').count()
    assert.equal(summary.drawnLegs, 3)
  }
  assert.equal(summary.directStatus, 200)
  assert.equal(summary.outcome, 'ready')
  assert.equal(body.operational_validity, 'unverified')
  console.log(JSON.stringify(summary, null, 2))
} finally {
  await browser.close()
}



