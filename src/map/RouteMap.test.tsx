import { act, fireEvent, render, screen } from '@testing-library/react'
import { Map as LeafletMap, Point, Polyline, TileLayer } from 'leaflet'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { RouteViewport } from '../components/RouteViewport'
import type { HistoricalRoute } from '../data/types'

const route: HistoricalRoute = {
  id: 'A3-1', from: 'Cerro Pino', to: 'San Luis', operator: 'Tundama',
  positions: [[5.84, -73.04], [5.81, -73.02]], sourceTimestamp: '2016-01-01T00:00:00Z',
  sourceSha256: 'a'.repeat(64), license: 'ODbL', sourceRef: 'https://example.com', operationalValidity: 'unverified',
}
const tileCoordinates = Object.assign(new Point(1, 2), { z: 13 })
let map: LeafletMap | undefined
const observers: { callback: ResizeObserverCallback; disconnect: ReturnType<typeof vi.fn> }[] = []

beforeEach(() => {
  vi.stubEnv('VITE_TILE_URL', '')
  vi.stubEnv('VITE_TILE_ATTRIBUTION', '')
  vi.stubEnv('VITE_CARTO_BASEMAPS_KEY', '')
  map = undefined
  observers.length = 0
  // jsdom has no layout or SVG capability detection; Leaflet itself stays real.
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(600)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400)
  Object.defineProperty(SVGSVGElement.prototype, 'createSVGRect', { configurable: true, value: () => ({}) })
  vi.stubGlobal('ResizeObserver', class {
    disconnect = vi.fn()
    observe = vi.fn()
    constructor(callback: ResizeObserverCallback) { observers.push({ callback, disconnect: this.disconnect }) }
  })
  const addLayer = LeafletMap.prototype.addLayer
  vi.spyOn(LeafletMap.prototype, 'addLayer').mockImplementation(function (this: LeafletMap, layer) {
    map = addLayer.call(this, layer)
    return map
  })
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

function lines() {
  const result: Polyline[] = []
  map?.eachLayer(layer => { if (layer instanceof Polyline) result.push(layer) })
  return result
}

it('keeps one map, swaps coordinates and removes its line on loading or invalid data', () => {
  const { rerender } = render(<RouteViewport route={route} />)
  expect(document.querySelector('.leaflet-container')).not.toBeNull()
  const original = map
  expect(lines()).toHaveLength(1)
  expect(lines()[0].getLatLngs()).toEqual([{ lat: 5.84, lng: -73.04 }, { lat: 5.81, lng: -73.02 }])
  rerender(<RouteViewport route={{ ...route, id: 'A3-2', positions: [[5.81, -73.02], [5.84, -73.04]] }} />)
  expect(map).toBe(original)
  expect(lines()).toHaveLength(1)
  expect(lines()[0].getLatLngs()).toEqual([{ lat: 5.81, lng: -73.02 }, { lat: 5.84, lng: -73.04 }])
  rerender(<RouteViewport route={null} />)
  expect(map).toBe(original)
  expect(lines()).toHaveLength(0)
  expect(screen.getByRole('button', { name: 'Centrar mapa' })).toBeEnabled()
})

it('fits the route again, reacts to resizing and disconnects its observer', () => {
  const { unmount } = render(<RouteViewport route={route} />)
  expect(map).toBeDefined()
  act(() => map!.setView([0, 0], 3))
  fireEvent.click(screen.getByRole('button', { name: 'Centrar mapa' }))
  expect(map!.getBounds().contains([5.84, -73.04])).toBe(true)
  expect(map!.getBounds().contains([5.81, -73.02])).toBe(true)
  const invalidate = vi.spyOn(map!, 'invalidateSize')
  act(() => observers[0].callback([], {} as ResizeObserver))
  expect(invalidate).toHaveBeenCalled()
  unmount()
  expect(observers[0].disconnect).toHaveBeenCalledOnce()
})

it.each([
  ['origin', 'origen'],
  ['destination', 'destino'],
] as const)('confirms the map center once when picking %s and still accepts a map click', (picking, label) => {
  const onPick = vi.fn()
  render(<RouteViewport route={null} plannerOverlay={{
    origin: null, destination: null, alternative: null, picking,
  }} onPick={onPick} />)
  const center = { lat: 5.83, lng: -73.02 }
  act(() => map!.setView(center, 16))

  fireEvent.click(screen.getByRole('button', { name: `Confirmar centro del mapa como ${label}` }), { clientX: 550, clientY: 30 })
  expect(onPick.mock.calls).toEqual([[{ lat: center.lat, lon: center.lng }]])

  fireEvent.click(map!.getContainer(), { clientX: 150, clientY: 150 })
  expect(onPick).toHaveBeenCalledTimes(2)
  expect(onPick.mock.lastCall?.[0]).not.toEqual({ lat: center.lat, lon: center.lng })
})

it('keeps the line and attribution after tile failure and recovers on a successful batch', () => {
  render(<RouteViewport route={route} />)
  const [tiles] = tileLayers()
  expect(tiles).toBeDefined()
  act(() => { tiles!.fire('loading'); tiles!.fire('tileerror'); tiles!.fire('load') })
  expect(screen.getByText(/Fondo del mapa no disponible/)).toBeInTheDocument()
  expect(lines()).toHaveLength(1)
  expect(screen.getByRole('link', { name: /OpenStreetMap/ })).toBeInTheDocument()
  act(() => { tiles!.fire('loading'); tiles!.fire('tileload'); tiles!.fire('load') })
  expect(screen.queryByText(/Fondo del mapa no disponible/)).not.toBeInTheDocument()
})
it('switches CARTO styles and clears tile errors without disturbing the map or route', () => {
  vi.stubEnv('VITE_CARTO_BASEMAPS_KEY', 'public+test&key')
  const { rerender } = render(<RouteViewport route={route} appearance="light" />)
  const original = map
  const line = lines()[0]
  const positron = tileLayers()[0]
  expect(positron.getTileUrl(tileCoordinates)).toMatch(/cartocdn\.com\/light_nolabels\/.*\.png\?key=public%2Btest%26key$/)
  expect(tileLayers()[1].getTileUrl(tileCoordinates)).toMatch(/cartocdn\.com\/light_only_labels\//)
  expect(screen.getByRole('link', { name: 'CARTO' })).toHaveAttribute('href', 'https://carto.com/attribution/')
  expect(screen.getByRole('link', { name: /OpenStreetMap/ })).toBeInTheDocument()

  act(() => positron.fire('tileerror'))
  expect(screen.getByRole('note')).toBeInTheDocument()
  rerender(<RouteViewport route={route} appearance="dark" />)
  expect(map).toBe(original)
  expect(lines()).toEqual([line])
  expect(tileLayers()).toHaveLength(2)
  expect(tileLayers()[0].getTileUrl(tileCoordinates)).toMatch(/cartocdn\.com\/dark_nolabels\//)
  expect(tileLayers()[1].getTileUrl(tileCoordinates)).toMatch(/cartocdn\.com\/dark_only_labels\//)
  expect(screen.getByRole('region')).toHaveAttribute('data-basemap', 'carto')
  expect(screen.queryByRole('note')).not.toBeInTheDocument()
})

it('honors an explicit tile URL and its attribution ahead of CARTO', () => {
  vi.stubEnv('VITE_CARTO_BASEMAPS_KEY', 'public-test-key')
  vi.stubEnv('VITE_TILE_URL', 'https://tiles.example.test/{z}/{x}/{y}.png')
  vi.stubEnv('VITE_TILE_ATTRIBUTION', 'Crédito de prueba')
  render(<RouteViewport route={route} appearance="dark" />)
  expect(tileLayers()[0].getTileUrl(tileCoordinates)).toMatch(/^https:\/\/tiles\.example\.test\//)
  expect(screen.getByText(/Crédito de prueba/)).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'CARTO' })).not.toBeInTheDocument()
})

it('uses OpenStreetMap in dark mode when no CARTO key or tile override is configured', () => {
  render(<RouteViewport route={route} appearance="dark" />)
  expect(tileLayers()[0].getTileUrl(tileCoordinates)).toMatch(/^https:\/\/tile\.openstreetmap\.org\//)
  expect(screen.getByRole('link', { name: /OpenStreetMap/ })).toBeInTheDocument()
})

function tileLayers() {
  const result: TileLayer[] = []
  map?.eachLayer(layer => { if (layer instanceof TileLayer) result.push(layer) })
  return result
}
