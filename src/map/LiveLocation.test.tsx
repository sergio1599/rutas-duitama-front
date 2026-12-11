import { act, fireEvent, render, screen } from '@testing-library/react'
import { Circle, Map as LeafletMap, Marker } from 'leaflet'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { RouteViewport } from '../components/RouteViewport'
import type { HistoricalRoute } from '../data/types'
import { es } from '../i18n/messages/es'
import type { LiveLocation, LocationStatus } from '../location/useLiveLocation'
import type { Fix } from '../location/progress'
import { liveDotZIndexOffset, stopPinZIndexOffset } from './config'

const route: HistoricalRoute = {
  id: 'A3-1', from: 'Cerro Pino', to: 'San Luis', operator: 'Tundama',
  positions: [[5.84, -73.04], [5.81, -73.02]], sourceTimestamp: '2016-01-01T00:00:00Z',
  sourceSha256: 'a'.repeat(64), license: 'ODbL', sourceRef: 'https://example.com', operationalValidity: 'unverified',
}
let map: LeafletMap | undefined

beforeEach(() => {
  vi.stubEnv('VITE_TILE_URL', '')
  vi.stubEnv('VITE_TILE_ATTRIBUTION', '')
  vi.stubEnv('VITE_CARTO_BASEMAPS_KEY', '')
  map = undefined
  // jsdom has no layout or SVG capability detection; Leaflet itself stays real.
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(600)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400)
  Object.defineProperty(SVGSVGElement.prototype, 'createSVGRect', { configurable: true, value: () => ({}) })
  vi.stubGlobal('ResizeObserver', class { disconnect = vi.fn(); observe = vi.fn() })
  const addLayer = LeafletMap.prototype.addLayer
  vi.spyOn(LeafletMap.prototype, 'addLayer').mockImplementation(function (this: LeafletMap, layer) {
    map = addLayer.call(this, layer)
    return map
  })
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

const retry = vi.fn()
function fix(lat: number, lon: number, accuracy = 25): Fix { return { lat, lon, accuracy, timestamp: Date.now() } }
function located(value: Fix | null, status: LocationStatus = value ? 'active' : 'locating'): LiveLocation {
  return { status, fix: value, retry }
}
function layersOf<T>(type: abstract new (...args: never[]) => T): T[] {
  const result: T[] = []
  map?.eachLayer(layer => { if (layer instanceof type) result.push(layer as T) })
  return result
}
const dots = () => document.querySelectorAll('.live-location-dot')

it('draws one dot and an accuracy circle with the fix radius', () => {
  render(<RouteViewport route={null} location={located(fix(5.83, -73.03))} />)
  expect(dots()).toHaveLength(1)
  const circles = layersOf(Circle)
  expect(circles).toHaveLength(1)
  expect(circles[0].getRadius()).toBe(25)
  expect(document.querySelector('.live-location-accuracy')).not.toBeNull()
  expect(dots()[0]).toHaveAttribute('title', es.location.you)
})

it('draws the dot above the trip pins and the accuracy circle under them', () => {
  render(<RouteViewport route={null} location={located(fix(5.83, -73.03))} />)
  const [marker] = layersOf(Marker)
  expect(marker.options.zIndexOffset).toBe(liveDotZIndexOffset)
  expect(liveDotZIndexOffset).toBeGreaterThan(stopPinZIndexOffset)
  expect(marker.options.pane).toBe('markerPane')
  expect(layersOf(Circle)[0].options.pane).toBe('overlayPane')
})

it('moves the same dot on a new fix', () => {
  const { rerender } = render(<RouteViewport route={null} location={located(fix(5.83, -73.03))} />)
  const [marker] = layersOf(Marker)
  rerender(<RouteViewport route={null} location={located(fix(5.831, -73.031, 12))} />)
  expect(dots()).toHaveLength(1)
  expect(layersOf(Marker)).toEqual([marker])
  expect(marker.getLatLng()).toEqual({ lat: 5.831, lng: -73.031 })
  expect(layersOf(Circle)[0].getRadius()).toBe(12)
})

it('centers once on the first fix inside coverage without a route', () => {
  const { rerender } = render(<RouteViewport route={null} location={located(null)} />)
  const setView = vi.spyOn(map!, 'setView')
  rerender(<RouteViewport route={null} location={located(fix(5.83, -73.03))} />)
  rerender(<RouteViewport route={null} location={located(fix(5.832, -73.032))} />)
  expect(setView).toHaveBeenCalledOnce()
  expect(setView.mock.calls[0][0]).toEqual([5.83, -73.03])
  expect(setView.mock.calls[0][1]).toBe(16)
})

it('does not center outside coverage or when a route is drawn', () => {
  const outside = render(<RouteViewport route={null} location={located(null)} />)
  let setView = vi.spyOn(map!, 'setView')
  outside.rerender(<RouteViewport route={null} location={located(fix(4.6, -74.08))} />)
  expect(setView).not.toHaveBeenCalled()
  expect(dots()).toHaveLength(1)
  outside.unmount()

  const withRoute = render(<RouteViewport route={route} location={located(null)} />)
  setView = vi.spyOn(map!, 'setView')
  withRoute.rerender(<RouteViewport route={route} location={located(fix(5.83, -73.03))} />)
  expect(setView).not.toHaveBeenCalled()
})

it('location button retries when denied', () => {
  render(<RouteViewport route={null} location={{ status: 'denied', fix: null, retry }} />)
  retry.mockClear()
  const button = screen.getByRole('button', { name: es.location.denied })
  fireEvent.click(button)
  expect(retry).toHaveBeenCalledOnce()
})

it('location button explains an error and retries', () => {
  render(<RouteViewport route={null} location={{ status: 'error', fix: null, retry }} />)
  retry.mockClear()
  fireEvent.click(screen.getByRole('button', { name: es.location.error }))
  expect(retry).toHaveBeenCalledOnce()
})

it('location button explains a device without location and does nothing', () => {
  const onChange = vi.fn()
  render(<RouteViewport route={route} location={{ status: 'unavailable', fix: null, retry }} follow={{ active: true, onChange }} />)
  retry.mockClear()
  const button = screen.getByRole('button', { name: es.location.unavailable })
  expect(button).toHaveAttribute('aria-disabled', 'true')
  expect(button).not.toHaveAttribute('aria-pressed')
  fireEvent.click(button)
  expect(retry).not.toHaveBeenCalled()
  expect(onChange).not.toHaveBeenCalled()
})

it('location button centers on the fix outside a trip', () => {
  render(<RouteViewport route={route} location={located(fix(5.83, -73.03))} />)
  const setView = vi.spyOn(map!, 'setView')
  fireEvent.click(screen.getByRole('button', { name: es.location.showMine }))
  expect(setView).toHaveBeenCalledOnce()
  expect(setView.mock.calls[0][0]).toEqual([5.83, -73.03])
  expect(setView.mock.calls[0][1]).toBeGreaterThanOrEqual(16)
})

it('follow pans on each fix and stops after a user drag', () => {
  const onChange = vi.fn()
  const { rerender } = render(<RouteViewport route={route} location={located(fix(5.83, -73.03))} follow={{ active: true, onChange }} />)
  expect(map!.getZoom()).toBe(17)
  expect(screen.getByRole('button', { name: es.location.following })).toHaveAttribute('aria-pressed', 'true')
  const panTo = vi.spyOn(map!, 'panTo')
  rerender(<RouteViewport route={route} location={located(fix(5.831, -73.031))} follow={{ active: true, onChange }} />)
  expect(panTo).toHaveBeenCalledOnce()
  expect(panTo.mock.calls[0][0]).toEqual([5.831, -73.031])
  expect(map!.getZoom()).toBe(17)
  expect(onChange).not.toHaveBeenCalled()
  act(() => { map!.fire('dragstart') })
  expect(onChange).toHaveBeenCalledWith(false)
})

it('stops following on a user zoom and resumes from the button', () => {
  const onChange = vi.fn()
  const { rerender } = render(<RouteViewport route={route} location={located(fix(5.83, -73.03))} follow={{ active: true, onChange }} />)
  act(() => { map!.setZoom(15) })
  expect(onChange).toHaveBeenCalledWith(false)
  onChange.mockClear()
  rerender(<RouteViewport route={route} location={located(fix(5.83, -73.03))} follow={{ active: false, onChange }} />)
  const toggle = screen.getByRole('button', { name: es.location.follow })
  expect(toggle).toHaveAttribute('aria-pressed', 'false')
  fireEvent.click(toggle)
  expect(onChange).toHaveBeenCalledWith(true)
  const panTo = vi.spyOn(map!, 'panTo')
  rerender(<RouteViewport route={route} location={located(fix(5.83, -73.03))} follow={{ active: true, onChange }} />)
  expect(panTo).toHaveBeenCalledOnce()
  expect(map!.getZoom()).toBe(15)
})

it('Centrar during a trip stops following even when the fit keeps the zoom', () => {
  const onChange = vi.fn()
  render(<RouteViewport route={route} location={located(fix(5.83, -73.03))} follow={{ active: true, onChange }} />)
  // A fit that only pans fires no zoomstart, so the release must be explicit.
  const fitBounds = vi.spyOn(map!, 'fitBounds').mockImplementation(function (this: LeafletMap) { return this })
  fireEvent.click(screen.getByRole('button', { name: es.map.center }))
  expect(onChange).toHaveBeenCalledWith(false)
  expect(fitBounds).toHaveBeenCalledOnce()
})

it('holds a reading that arrives during the follow zoom until the zoom ends', () => {
  // Leave the follow zoom in flight: Leaflet animates it in a browser, so zoomend comes later.
  const setView = LeafletMap.prototype.setView
  vi.spyOn(LeafletMap.prototype, 'setView').mockImplementation(function (this: LeafletMap, center, zoom, options) {
    if (zoom !== 17) return setView.call(this, center, zoom, options)
    this.fire('zoomstart')
    return this
  })
  const onChange = vi.fn()
  const { rerender } = render(<RouteViewport route={route} location={located(fix(5.83, -73.03))} follow={{ active: true, onChange }} />)
  const panTo = vi.spyOn(map!, 'panTo')
  rerender(<RouteViewport route={route} location={located(fix(5.831, -73.031))} follow={{ active: true, onChange }} />)
  rerender(<RouteViewport route={route} location={located(fix(5.832, -73.032))} follow={{ active: true, onChange }} />)
  expect(panTo).not.toHaveBeenCalled()
  act(() => { map!.fire('zoomend') })
  expect(panTo).toHaveBeenCalledOnce()
  expect(panTo.mock.calls[0][0]).toEqual([5.832, -73.032])
  expect(onChange).not.toHaveBeenCalled()
})

it('pans again when follow is turned back on after being turned off during the follow zoom', () => {
  // The follow zoom never ends (no zoomend): follow is turned off while it is in flight.
  const setView = LeafletMap.prototype.setView
  vi.spyOn(LeafletMap.prototype, 'setView').mockImplementation(function (this: LeafletMap, center, zoom, options) {
    if (zoom !== 17) return setView.call(this, center, zoom, options)
    this.fire('zoomstart')
    return this
  })
  const onChange = vi.fn()
  const { rerender } = render(<RouteViewport route={route} location={located(fix(5.83, -73.03))} follow={{ active: true, onChange }} />)
  const panTo = vi.spyOn(map!, 'panTo')
  rerender(<RouteViewport route={route} location={located(fix(5.83, -73.03))} follow={{ active: false, onChange }} />)
  rerender(<RouteViewport route={route} location={located(fix(5.831, -73.031))} follow={{ active: true, onChange }} />)
  expect(panTo).toHaveBeenCalledOnce()
  expect(panTo.mock.calls[0][0]).toEqual([5.831, -73.031])
  rerender(<RouteViewport route={route} location={located(fix(5.832, -73.032))} follow={{ active: true, onChange }} />)
  expect(panTo).toHaveBeenCalledTimes(2)
})

it('refits the route when follow becomes null', () => {
  const onChange = vi.fn()
  const { rerender } = render(<RouteViewport route={route} location={located(fix(5.83, -73.03))} follow={{ active: true, onChange }} />)
  const fitBounds = vi.spyOn(map!, 'fitBounds')
  rerender(<RouteViewport route={route} location={located(fix(5.83, -73.03))} follow={null} />)
  expect(fitBounds).toHaveBeenCalledOnce()
  expect(screen.getByRole('button', { name: es.location.showMine })).not.toHaveAttribute('aria-pressed')
})

it('keeps a single MapContainer across follow changes', () => {
  const onChange = vi.fn()
  const { rerender } = render(<RouteViewport route={route} location={located(fix(5.83, -73.03))} />)
  const original = map
  rerender(<RouteViewport route={route} location={located(fix(5.83, -73.03))} follow={{ active: true, onChange }} />)
  rerender(<RouteViewport route={route} location={located(fix(5.83, -73.03))} follow={{ active: false, onChange }} />)
  rerender(<RouteViewport route={route} location={located(fix(5.83, -73.03))} follow={null} />)
  expect(map).toBe(original)
  expect(document.querySelectorAll('.leaflet-container')).toHaveLength(1)
  expect(dots()).toHaveLength(1)
})
