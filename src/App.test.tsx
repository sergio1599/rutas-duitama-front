import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { candidate, controlledHttp, catalogFixture, dynamicFixture } from './test/controlledHttp'

function chooseRoute(input: HTMLElement, value: string) {
  fireEvent.change(input, { target: { value } })
  fireEvent.keyDown(input, { key: 'Enter' })
}


afterEach(() => { vi.unstubAllGlobals(); localStorage.clear() })

const historicalNotice = 'Recorrido histórico de 2016. Operación actual sin confirmar'

function renderExplorer() {
  const app = render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Explorar rutas' }))
  return app
}

it('opens the planner before entering the catalog', () => {
  controlledHttp()
  render(<App />)
  expect(screen.getByRole('button', { name: 'Planear viaje' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('combobox', { name: 'Origen' })).toBeVisible()
})

it('persists an explicit color theme when the app is reopened', () => {
  controlledHttp()
  const first = render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar a modo oscuro' }))
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
  first.unmount()
  render(<App />)
  expect(screen.getByRole('button', { name: 'Cambiar a modo claro' })).toBeVisible()
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
})

it('translates the interface from the language menu and keeps the choice on reopen', () => {
  controlledHttp()
  const first = render(<App />)
  fireEvent.click(screen.getByRole('button', { name: 'Idioma: Español' }))
  fireEvent.click(screen.getByRole('menuitemradio', { name: 'Français' }))
  expect(document.documentElement).toHaveAttribute('lang', 'fr')
  expect(screen.getByRole('heading', { level: 1, name: 'Planificateur de trajets' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Planifier un trajet' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('combobox', { name: 'Départ' })).toBeVisible()
  expect(screen.getByRole('button', { name: 'Passer en mode sombre' })).toBeVisible()
  first.unmount()
  render(<App />)
  expect(screen.getByRole('button', { name: 'Langue: Français' })).toHaveTextContent('FR')
})

it('responds to live system theme changes until a manual theme is chosen', () => {
  controlledHttp()
  const media = Object.assign(new EventTarget(), { matches: false })
  vi.stubGlobal('matchMedia', () => media)
  render(<App />)
  expect(document.documentElement).toHaveAttribute('data-theme', 'light')
  act(() => {
    media.matches = true
    media.dispatchEvent(new Event('change'))
  })
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark')
  fireEvent.click(screen.getByRole('button', { name: 'Cambiar a modo claro' }))
  expect(document.documentElement).toHaveAttribute('data-theme', 'light')
  act(() => media.dispatchEvent(new Event('change')))
  expect(document.documentElement).toHaveAttribute('data-theme', 'light')
})

it('renders an unknown historical date while retaining an invalid pending direction', async () => {
  const { catalog, bytes } = dynamicFixture()
  const entry = catalog.routes.find((item: { id: string }) => item.id === 'A12-1')
  entry.source.timestamp = entry.source.license = null
  const data = JSON.parse(bytes)
  for (const metadata of [data.provenance, data.features[0].properties]) {
    metadata.source_timestamp = metadata.license = null
  }
  const nullableBytes = JSON.stringify(data)
  entry.geometry.sha256 = createHash('sha256').update(nullableBytes).digest('hex')
  catalog.routes[0].source.timestamp = catalog.routes[0].source.license = null
  catalog.routes[0].reasons = ['source_timestamp_invalid', 'source_license_invalid']
  const requests = controlledHttp({ catalog })
  renderExplorer()
  await waitFor(() => expect(requests).toHaveLength(1))
  chooseRoute(screen.getByRole('combobox', { name: 'Ruta histórica' }), 'A12')
  await act(async () => requests[1].respond(nullableBytes))
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/A12-1.*disponible/))
  const detail = screen.getByRole('region', { name: 'Detalle del recorrido' })
  expect(detail).toHaveTextContent(/Fecha del registro histórico.*Sin documentar/)
  expect(detail).not.toHaveTextContent('Licencia de los datos')
  expect(detail).not.toHaveTextContent('1970')
  // The ready metadata commit can precede Leaflet's external layer effect.
  // Wait for the actual drawn candidate before proving the pending selection clears it.
  await waitFor(() => expect(document.querySelectorAll('.leaflet-overlay-pane path')).toHaveLength(1))
  chooseRoute(screen.getByRole('combobox', { name: 'Ruta histórica' }), 'A1')
  expect(screen.getByRole('status')).toHaveTextContent(/A1-1.*Pendiente/)
  expect(detail).toHaveTextContent('La fecha declarada del origen no es válida')
  expect(detail).toHaveTextContent('La licencia declarada del origen está vacía o no es válida')
  expect(requests).toHaveLength(2)
  await waitFor(() => expect(document.querySelectorAll('.leaflet-overlay-pane path')).toHaveLength(0))
})

describe('historical catalog', () => {
  it('shows dated B7 sources for either direction and drops them when another route is selected', async () => {
    const catalog = catalogFixture()
    const published = JSON.parse(readFileSync('public/data/catalog/catalog.json', 'utf8'))
    catalog.routes = catalog.routes.map((entry: { route_code: string; id: string }) => entry.route_code === 'B7'
      ? published.routes.find((route: { id: string }) => route.id === entry.id)
      : entry)
    const requests = controlledHttp({ catalog })
    renderExplorer()
    await waitFor(() => expect(requests).toHaveLength(1))
    const routeSelector = screen.getByRole('combobox', { name: 'Ruta histórica' })
    chooseRoute(routeSelector, 'B7')

    for (const direction of ['B7-1', 'B7-2']) {
      chooseRoute(screen.getByRole('combobox', { name: 'Sentido del recorrido' }), direction)
      const request = requests.find(({ url }) => url.endsWith(`/${direction}-candidate.geojson`))!
      await act(async () => request.respond(candidate(direction)))
      const detail = await screen.findByRole('region', { name: 'Detalle del recorrido' })
      const evidence = within(detail).getByRole('region', { name: 'Información documentada' })
      expect(evidence).toHaveTextContent(/Febrero de 2026.*Centro Regional Universitario/i)
      expect(evidence).toHaveTextContent(/Septiembre de 2026.*trazado autorizado/i)
      expect(within(evidence).getByRole('link', { name: /UPTC/ })).toHaveAttribute('href', expect.stringMatching(/^https:\/\/www\.uptc\.edu\.co\//))
      expect(within(evidence).getByRole('link', { name: /Ministerio de Transporte/ })).toHaveAttribute('href', expect.stringMatching(/^https:\/\/mintransporte\.gov\.co\//))
      expect(within(detail).getByText('Héroes LTDA')).toBeVisible()
      expect(detail).not.toHaveTextContent('Estado actual')
      expect(screen.getByText(historicalNotice)).toBeInTheDocument()
    }

    chooseRoute(routeSelector, 'A1')
    expect(screen.getByRole('region', { name: 'Detalle del recorrido' })).toHaveTextContent('A1-1')
    expect(screen.queryByRole('region', { name: 'Información documentada' })).not.toBeInTheDocument()
  })

  it('keeps the historical context and labeled selection available during loading and error', async () => {
    const requests = controlledHttp()
    renderExplorer()
    await waitFor(() => expect(requests).toHaveLength(1))
    expect(screen.getByRole('heading', { name: 'Catálogo histórico' })).toBeInTheDocument()
    expect(screen.getByText(historicalNotice)).toBeInTheDocument()
    const selector = screen.getByRole('combobox', { name: 'Sentido del recorrido' })
    fireEvent.click(selector)
    expect(screen.getByRole('option', { name: /A3-1 · Cerro Pino → San Luis/ })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /A3-2 · San Luis → Cerro Pino/ })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/Cargando.*A3-1/)
    await act(async () => requests[0].respond({}, 404))
    expect(screen.getByText(historicalNotice)).toBeInTheDocument()
    expect(selector).toBeEnabled()
    expect(screen.getByRole('status')).toHaveTextContent(/A3-1.*404/)
    expect(screen.queryByRole('region', { name: 'Detalle del recorrido' })).not.toBeInTheDocument()
  })

  it('shows both directions with source evidence and clears old details while switching', async () => {
    const requests = controlledHttp()
    renderExplorer()
    await waitFor(() => expect(requests).toHaveLength(1))
    expect(requests).toHaveLength(1)
    await act(async () => requests[0].respond(candidate('A3-1')))
    const details = await screen.findByRole('region', { name: 'Detalle del recorrido' })
    expect(details).toHaveTextContent('A3-1')
    expect(details).toHaveTextContent('Cerro Pino → San Luis')
    expect(within(details).getByText('Trans Tundama S.A.')).toBeVisible()
    expect(within(details).getByText('A3-1')).toHaveAttribute('data-operator-family', 'A')
    expect(details).toHaveTextContent(/Fecha del registro histórico.*2016/)
    expect(details).not.toHaveTextContent(/Archivo de origen|SHA256|Estado actual|Licencia de los datos/)
    expect(within(details).queryByRole('link', { name: /Ver evidencia/ })).not.toBeInTheDocument()
    expect(within(details).queryByRole('link', { name: 'ODbL' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Mapa del recorrido histórico' })).toHaveTextContent('A3-1')
    chooseRoute(screen.getByRole('combobox', { name: 'Sentido del recorrido' }), 'A3-2')
    expect(screen.queryByRole('region', { name: 'Detalle del recorrido' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Mapa del recorrido histórico' })).not.toHaveTextContent('A3-1')
    await act(async () => requests[1].respond(candidate('A3-2')))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/A3-2.*disponible/))
    expect(screen.getByRole('region', { name: 'Detalle del recorrido' })).toHaveTextContent('San Luis → Cerro Pino')
    expect(screen.getByRole('status')).toHaveTextContent(/A3-2.*disponible/)
    const footer = within(screen.getByRole('contentinfo'))
    expect(footer.getByText(/puntos de abordaje y descenso son seguros o permitidos/)).toBeVisible()
    expect(footer.getByRole('link', { name: /OpenStreetMap/ })).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright')
    expect(footer.getByRole('link', { name: 'ODbL' })).toHaveAttribute('href', 'https://opendatacommons.org/licenses/odbl/1-0/')
  })

  it('keeps A3-2 detail and viewport when an earlier A3-1 HTTP response arrives late', async () => {
    const requests = controlledHttp()
    renderExplorer()
    await waitFor(() => expect(requests).toHaveLength(1))
    chooseRoute(screen.getByRole('combobox', { name: 'Sentido del recorrido' }), 'A3-2')
    await act(async () => requests[1].respond(candidate('A3-2')))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/A3-2.*disponible/))
    await act(async () => requests[0].respond(candidate('A3-1')))
    expect(screen.getByRole('region', { name: 'Detalle del recorrido' })).toHaveTextContent('A3-2')
    expect(screen.getByRole('region', { name: 'Mapa del recorrido histórico' })).toHaveTextContent('A3-2')
    expect(screen.getByRole('status')).toHaveTextContent(/A3-2.*disponible/)
  })

  it('retries a failed HTTP request with the current selection', async () => {
    const requests = controlledHttp()
    renderExplorer()
    await waitFor(() => expect(requests).toHaveLength(1))
    expect(requests).toHaveLength(1)
    await act(async () => requests[0].reject(new TypeError('Failed to fetch')))
    expect(screen.getByRole('status')).toHaveTextContent(/No se pudo cargar.*A3-1/)
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar carga' }))
    expect(screen.getByRole('status')).toHaveTextContent(/Cargando.*A3-1/)
    await act(async () => requests[1].respond(candidate('A3-1')))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/A3-1.*disponible/))
    expect(screen.getByRole('region', { name: 'Detalle del recorrido' })).toHaveTextContent('A3-1')
    expect(screen.queryByRole('button', { name: 'Reintentar carga' })).not.toBeInTheDocument()
  })

  it('retains autocomplete focus through keyboard selection and completed loading', async () => {
    const requests = controlledHttp()
    renderExplorer()
    await waitFor(() => expect(requests).toHaveLength(1))
    const selector = screen.getByRole('combobox', { name: 'Sentido del recorrido' })
    selector.focus()
    fireEvent.keyDown(selector, { key: 'ArrowDown' })
    chooseRoute(selector, 'A3-2')
    expect(selector).toHaveFocus()
    await act(async () => requests[1].respond(candidate('A3-2')))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/A3-2.*disponible/))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/A3-2.*disponible/))
    expect(selector).toHaveFocus()
  })

  it('rejects wrong-route HTTP data without exposing a viewport or detail for another selection', async () => {
    const requests = controlledHttp()
    renderExplorer()
    await waitFor(() => expect(requests).toHaveLength(1))
    chooseRoute(screen.getByRole('combobox', { name: 'Sentido del recorrido' }), 'A3-2')
    await act(async () => requests[1].respond(candidate('A3-1')))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/A3-2.*SHA256|A3-1.*disponible/))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/A3-2.*SHA256/))
    expect(screen.queryByRole('region', { name: 'Detalle del recorrido' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Mapa del recorrido histórico' })).not.toHaveTextContent('A3-1')
  })
})

it('lists naturally ordered routes and exposes pending source metadata without geometry fetch', async () => {
  const catalog = catalogFixture()
  catalog.routes[0].from = catalog.routes[0].to = catalog.routes[0].operator = null
  catalog.routes[0].source.timestamp = catalog.routes[0].source.license = catalog.routes[0].source.sha256 = null
  catalog.routes[0].reasons = ['source_unreadable', 'future_reason']
  const requests = controlledHttp({ catalog })
  renderExplorer()
  await waitFor(() => expect(requests).toHaveLength(1))
  const routes = screen.getByRole('combobox', { name: 'Ruta histórica' })
  fireEvent.click(routes)
  expect(screen.getAllByRole('option').slice(0, 11).map(option => option.textContent)).toEqual(['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10', 'A11'])
  chooseRoute(routes, 'A1')
  expect(screen.getByRole('combobox', { name: 'Sentido del recorrido' })).toHaveProperty('value', expect.stringMatching(/^A1-1 ·/))
  expect(screen.getByRole('status')).toHaveTextContent(/A1-1.*Pendiente/)
  const detail = screen.getByRole('region', { name: 'Detalle del recorrido' })
  expect(detail).toHaveTextContent('Sin documentar')
  expect(detail).toHaveTextContent('No se pudo leer el archivo de origen')
  expect(detail).toHaveTextContent('future reason')
  expect(detail).not.toHaveTextContent('1970')
  expect(document.querySelectorAll('.leaflet-overlay-pane path')).toHaveLength(0)
  await act(async () => requests[0].respond(candidate('A3-1')))
  expect(requests).toHaveLength(1)
  expect(detail).toHaveTextContent('A1-1')
  expect(document.querySelectorAll('.leaflet-overlay-pane path')).toHaveLength(0)
  chooseRoute(screen.getByRole('combobox', { name: 'Sentido del recorrido' }), 'A1-2')
  chooseRoute(routes, 'A2')
  expect(screen.getByRole('combobox', { name: 'Sentido del recorrido' })).toHaveProperty('value', expect.stringMatching(/^A2-1 ·/))
})

it('reports missing catalog and retries its actual HTTP request before selecting any geometry', async () => {
  const requests = controlledHttp({ autoCatalog: false })
  renderExplorer()
  expect(screen.getByRole('status')).toHaveTextContent(/Cargando catálogo/)
  await act(async () => requests[0].respond({}, 404))
  expect(screen.getByRole('status')).toHaveTextContent(/Catálogo.*404/)
  expect(screen.queryByRole('combobox', { name: 'Ruta histórica' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar carga' }))
  expect(requests).toHaveLength(2)
  await act(async () => requests[1].respond(JSON.parse((await import('node:fs')).readFileSync('public/data/catalog/manifest.json', 'utf8'))))
  await act(async () => requests[2].respond((await import('node:fs')).readFileSync('public/data/catalog/catalog.json', 'utf8')))
  await waitFor(() => expect(requests).toHaveLength(4))
  expect(requests[3].url).toContain('A3-1-candidate')
})

it('makes an empty catalog clear and keeps the map without a line', async () => {
  const catalog = catalogFixture()
  catalog.routes = []
  const requests = controlledHttp({ catalog })
  renderExplorer()
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('No hay sentidos documentados'))
  expect(screen.queryByRole('combobox', { name: 'Ruta histórica' })).not.toBeInTheDocument()
  expect(requests).toHaveLength(0)
  expect(document.querySelectorAll('.leaflet-container')).toHaveLength(1)
  expect(document.querySelectorAll('.leaflet-overlay-pane path')).toHaveLength(0)
})

it('loads a catalog-defined non-A3 candidate through the real adapter and renders one Leaflet line', async () => {
  const { catalog, bytes } = dynamicFixture()
  const requests = controlledHttp({ catalog })
  renderExplorer()
  await waitFor(() => expect(requests).toHaveLength(1))
  const original = document.querySelector('.leaflet-container')
  chooseRoute(screen.getByRole('combobox', { name: 'Ruta histórica' }), 'A12')
  expect(requests).toHaveLength(2)
  expect(requests[1].url).toBe('/data/catalog/A12-1-candidate.geojson')
  await act(async () => requests[1].respond(bytes))
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/A12-1.*disponible/))
  expect(screen.getByRole('region', { name: 'Detalle del recorrido' })).toHaveTextContent('Sin documentar')
  // React Leaflet attaches its external layer in an effect after the ready DOM commit.
  await waitFor(() => expect(document.querySelectorAll('.leaflet-overlay-pane path')).toHaveLength(1))
  expect(document.querySelector('.leaflet-container')).toBe(original)
  await act(async () => requests[0].respond(candidate('A3-1')))
  expect(screen.getByRole('status')).toHaveTextContent(/A12-1.*disponible/)
  chooseRoute(screen.getByRole('combobox', { name: 'Ruta histórica' }), 'A1')
  await waitFor(() => expect(document.querySelectorAll('.leaflet-overlay-pane path')).toHaveLength(0))
  expect(document.querySelector('.leaflet-container')).toBe(original)
})
it('retains the same map while opening planner and returning to explorer', async () => {
 const requests = controlledHttp();renderExplorer()
 await waitFor(()=>expect(requests).toHaveLength(1))
 const map = document.querySelector('.leaflet-container')
 fireEvent.click(screen.getByRole('button',{name:'Planear viaje'}))
 expect(screen.getByLabelText('Origen')).toBeInTheDocument()
 expect(document.querySelector('.leaflet-container')).toBe(map)
 fireEvent.click(screen.getByRole('button',{name:'Explorar rutas'}))
 expect(screen.getByRole('combobox',{name:'Ruta histórica'})).toBeEnabled()
 expect(document.querySelector('.leaflet-container')).toBe(map)
 expect(fireEvent.click(screen.getByRole('link', { name: 'Rutas Duitama' }))).toBe(false)
 expect(screen.getByLabelText('Origen')).toBeVisible()
 expect(document.querySelector('.leaflet-container')).toBe(map)
})

it('tells offline visitors the historical explorer still works and keeps the planner editable', () => {
  controlledHttp()
  const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  try {
    render(<App />)
    expect(screen.getAllByText('Sin conexión. Puedes explorar los recorridos históricos')).toHaveLength(1)
    expect(screen.getByRole('combobox', { name: 'Origen' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Buscar viajes' })).toHaveAccessibleDescription(/requiere conexión/)
    onLine.mockReturnValue(true)
    act(() => { window.dispatchEvent(new Event('online')) })
    expect(screen.queryByText('Sin conexión. Puedes explorar los recorridos históricos')).toBeNull()
  } finally {
    onLine.mockRestore()
  }
})

it('offers no install action where the browser cannot install', () => {
  controlledHttp()
  render(<App />)
  expect(screen.queryByRole('button', { name: 'Instalar app' })).toBeNull()
})
