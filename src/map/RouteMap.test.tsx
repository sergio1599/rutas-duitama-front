import { act, fireEvent, render, screen } from '@testing-library/react'
import { Map as LeafletMap, Polyline, TileLayer } from 'leaflet'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { RouteViewport } from '../components/RouteViewport'
import type { HistoricalRoute } from '../data/types'

const route: HistoricalRoute = {
  id: 'A3-1', from: 'Cerro Pino', to: 'San Luis', operator: 'Tundama',
  positions: [[5.84, -73.04], [5.81, -73.02]], sourceTimestamp: '2016-01-01T00:00:00Z',
  sourceSha256: 'a'.repeat(64), license: 'ODbL', sourceRef: 'https://example.com', operationalValidity: 'unverified',
}
let map: LeafletMap | undefined
const observers: { callback: ResizeObserverCallback; disconnect: ReturnType<typeof vi.fn> }[] = []

beforeEach(() => {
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
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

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
  expect(screen.getByRole('button', { name: 'Ver recorrido completo' })).toBeDisabled()
})

it('fits the route again, reacts to resizing and disconnects its observer', () => {
  const { unmount } = render(<RouteViewport route={route} />)
  expect(map).toBeDefined()
  act(() => map!.setView([0, 0], 3))
  fireEvent.click(screen.getByRole('button', { name: 'Ver recorrido completo' }))
  expect(map!.getBounds().contains([5.84, -73.04])).toBe(true)
  expect(map!.getBounds().contains([5.81, -73.02])).toBe(true)
  const invalidate = vi.spyOn(map!, 'invalidateSize')
  act(() => observers[0].callback([], {} as ResizeObserver))
  expect(invalidate).toHaveBeenCalled()
  unmount()
  expect(observers[0].disconnect).toHaveBeenCalledOnce()
})

it('keeps the line and attribution after tile failure and recovers on a successful batch', () => {
  render(<RouteViewport route={route} />)
  let tiles: TileLayer | undefined
  map?.eachLayer(layer => { if (layer instanceof TileLayer) tiles = layer })
  expect(tiles).toBeDefined()
  act(() => { tiles!.fire('loading'); tiles!.fire('tileerror'); tiles!.fire('load') })
  expect(screen.getByText(/Fondo del mapa no disponible/)).toBeInTheDocument()
  expect(lines()).toHaveLength(1)
  expect(screen.getByRole('link', { name: /OpenStreetMap/ })).toBeInTheDocument()
  act(() => { tiles!.fire('loading'); tiles!.fire('tileload'); tiles!.fire('load') })
  expect(screen.queryByText(/Fondo del mapa no disponible/)).not.toBeInTheDocument()
})
