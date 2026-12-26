import { useEffect, useRef, useState } from 'react'
import { operatorFamily } from '../data/routeOperators'
import type { LatLng } from '../data/types'
import { useI18n } from '../i18n'
import type { LiveLocation } from '../location/useLiveLocation'
import { insideCoverage } from '../location/geometry'
import { loadGoogleMapLibrary, loadGoogleMarkerLibrary } from '../planner/googlePlaces'
import type { Endpoint, Point } from '../planner/types'
import styles from '../components/RouteViewport.module.css'
import type { MapAppearance } from './config'
import type { Follow } from './LocationControls'
import { defaultMapCenter, defaultMapZoom, canAnimateMap } from './MapEffects'
import type { PlannerOverlay } from './PlannerLayers'

type Props = {
  appearance: MapAppearance
  positions: readonly LatLng[] | null
  family: ReturnType<typeof operatorFamily> | null
  overlay?: PlannerOverlay
  onPick: (point: Point) => void
  onAssign?: (endpoint: Endpoint, point: Point) => void
  location?: LiveLocation
  follow: Follow | null
  fitRequest: number
}

const [defaultLat, defaultLng] = defaultMapCenter
const center = { lat: defaultLat, lng: defaultLng }
const toGoogle = ({ lat, lon }: Point) => ({ lat, lng: lon })
const fromGoogle = (point: google.maps.LatLng): Point => ({ lat: point.lat(), lon: point.lng() })

export function GoogleRouteMap({ appearance, positions, family, overlay, onPick, onAssign, location, follow, fitRequest }: Props) {
  const { t } = useI18n()
  const canvas = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const [instance, setInstance] = useState<{ map: google.maps.Map; library: google.maps.MapsLibrary; Marker: typeof google.maps.Marker }>()
  const [failed, setFailed] = useState(false)
  const [provisional, setProvisional] = useState<Point | null>(null)
  const [reset, setReset] = useState(0)
  const firstFix = useRef(false)
  const lastFit = useRef(fitRequest)
  const camera = useRef<google.maps.CameraOptions | undefined>(undefined)
  const restoredMap = useRef<google.maps.Map | undefined>(undefined)
  const lastFrame = useRef({ positions, fitRequest, reset })
  const pick = overlay?.picking
  const itinerary = overlay?.alternative
  const map = instance?.map
  const frameLabel = positions?.length ? t.map.fitRoute : t.map.center

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    let cancelled = false
    let currentMap: google.maps.Map | undefined
    setInstance(undefined)
    setFailed(false)
    void Promise.all([loadGoogleMapLibrary(), loadGoogleMarkerLibrary()]).then(([library, { Marker }]) => {
      if (cancelled) return
      const previousCamera = camera.current
      const map = new library.Map(element, {
        ...previousCamera,
        center: previousCamera?.center ?? center,
        zoom: previousCamera?.zoom ?? defaultMapZoom,
        colorScheme: appearance === 'dark' ? 'DARK' : 'LIGHT',
        disableDefaultUI: true,
        zoomControl: false,
        clickableIcons: false,
        gestureHandling: 'cooperative',
        keyboardShortcuts: true,
      })
      if (previousCamera) restoredMap.current = map
      currentMap = map
      setInstance({ map, library, Marker })
    }).catch(() => { if (!cancelled) setFailed(true) })
    return () => {
      cancelled = true
      if (currentMap) camera.current = { center: currentMap.getCenter(), zoom: currentMap.getZoom() }
      element.replaceChildren()
    }
  }, [appearance])

  useEffect(() => {
    if (!map) return
    const media = window.matchMedia('(min-width: 52rem) and (hover: hover) and (pointer: fine)')
    const sync = () => map.setOptions({ gestureHandling: media.matches ? 'greedy' : 'cooperative' })
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [map])

  useEffect(() => {
    if (!map || !host.current) return
    const element = host.current
    const previous = lastFrame.current
    const preserveCamera = restoredMap.current === map && previous.positions === positions &&
      previous.fitRequest === fitRequest && previous.reset === reset
    lastFrame.current = { positions, fitRequest, reset }
    const fit = () => {
      if (positions?.length) {
        const bounds = new google.maps.LatLngBounds()
        for (const [lat, lng] of positions) bounds.extend({ lat, lng })
        if (!bounds.isEmpty()) map.fitBounds(bounds, 38)
      }
    }
    if (!preserveCamera && !follow?.active) fit()
    if (fitRequest !== lastFit.current) {
      lastFit.current = fitRequest
      if (!positions?.length) map.moveCamera({ center, zoom: defaultMapZoom })
    }
    let width = element.clientWidth
    let height = element.clientHeight
    const observer = new ResizeObserver(() => {
      if (element.clientWidth === width && element.clientHeight === height) return
      width = element.clientWidth
      height = element.clientHeight
      if (!follow?.active) fit()
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [map, positions, fitRequest, reset, follow?.active])

  useEffect(() => {
    if (!map) return
    if (pick || itinerary) setProvisional(null)
    const listener = map.addListener('click', (event: google.maps.MapMouseEvent) => {
      if (!event.latLng) return
      const point = fromGoogle(event.latLng)
      if (pick) onPick(point)
      else if (!itinerary && onAssign) setProvisional(point)
    })
    return () => listener.remove()
  }, [map, pick, itinerary, onPick, onAssign])

  useEffect(() => {
    if (!instance) return
    const { map, library, Marker } = instance
    const overlays: { setMap(map: null): void }[] = []
    function color(variable: string) {
      return getComputedStyle(document.documentElement).getPropertyValue(variable).trim()
    }
    function addLine(path: google.maps.LatLngLiteral[], family: Props['family'], walk = false) {
      const strokeColor = walk ? color('--route-walk') : ({
        A: appearance === 'dark' ? '#d7e9ff' : '#204589',
        B: appearance === 'dark' ? '#6599ff' : '#2865ce',
        C: appearance === 'dark' ? '#f5cf53' : '#a56f08',
      })[family ?? 'A'] ?? color('--route-one')
      overlays.push(new library.Polyline({
        map, path, strokeColor, strokeWeight: walk ? 4 : 5, strokeOpacity: walk ? 0 : 1,
        icons: walk ? [{
          icon: { path: 'M 0,-1 0,1', strokeColor, strokeOpacity: 1, strokeWeight: 3, scale: 2 },
          repeat: '12px',
        }] : undefined,
      }))
    }
    function addPin(point: Point | null | undefined, label: string, title: string, fillColor: string, offset = 0) {
      if (!point) return
      overlays.push(new Marker({
        map, position: toGoogle(point), title,
        label: { text: label, color: '#fff', fontWeight: '700' },
        icon: {
          path: 'M 0,-13 A 13,13 0 1,1 0,13 A 13,13 0 1,1 0,-13 Z',
          fillColor, fillOpacity: 1, strokeColor: '#fff', strokeWeight: 2,
          anchor: new google.maps.Point(0, offset),
        },
        zIndex: offset ? 2 : 1,
      }))
    }
    if (!overlay && positions) addLine(positions.map(([lat, lng]) => ({ lat, lng })), family)
    addPin(overlay?.origin, 'O', t.map.originChosen, '#2446a5')
    addPin(overlay?.destination, 'D', t.map.destinationChosen, '#a23224')
    if (itinerary) {
      const first = 'first' in itinerary ? itinerary.first : itinerary
      const second = 'second' in itinerary ? itinerary.second : null
      for (const [index, leg] of itinerary.legs.entries()) {
        addLine(leg.geometry.coordinates.map(([lng, lat]) => ({ lat, lng })),
          operatorFamily(index === 3 && second ? second : first), leg.kind === 'walk')
      }
      addPin(first.boarding.position.point, 'A', t.map.boardingOf(first.route_code), '#2446a5', 14)
      addPin((second ?? first).alighting.position.point, 'B', t.map.alightingOf((second ?? first).route_code), '#a23224', -14)
      if (second) {
        addPin(first.alighting.position.point, '1', t.map.transferAlightingOf(first.route_code), '#a23224', -14)
        addPin(second.boarding.position.point, '2', t.map.transferBoardingOn(second.route_code), '#2446a5', 14)
      }
    }
    return () => { for (const layer of overlays) layer.setMap(null) }
  }, [instance, overlay, itinerary, positions, family, appearance, t])

  const fix = location?.fix
  useEffect(() => {
    if (!instance || !fix) return
    const { map, library, Marker } = instance
    const circle = new library.Circle({
      map, center: toGoogle(fix), radius: fix.accuracy,
      fillColor: '#1f66e0', fillOpacity: .15, strokeColor: '#1f66e0', strokeOpacity: .25, clickable: false,
    })
    const dot = new Marker({
      map, position: toGoogle(fix), title: t.location.showMine, clickable: false, zIndex: 3,
      icon: { path: google.maps.SymbolPath.CIRCLE, scale: 7, fillColor: '#1f66e0', fillOpacity: 1, strokeColor: '#fff', strokeWeight: 2 },
    })
    return () => { circle.setMap(null); dot.setMap(null) }
  }, [instance, fix, t])

  useEffect(() => {
    if (!map || !fix) return
    if (follow?.active) {
      if ((map.getZoom() ?? 0) < 17) map.setZoom(17)
      if (canAnimateMap()) map.panTo(toGoogle(fix))
      else map.setCenter(toGoogle(fix))
    } else if (!firstFix.current && insideCoverage(fix)) {
      firstFix.current = true
      if (!positions?.length && !follow) map.moveCamera({ center: toGoogle(fix), zoom: 16 })
    }
  }, [map, fix, follow, positions])

  useEffect(() => {
    if (!map || !follow?.active) return
    const listener = map.addListener('dragstart', () => follow.onChange(false))
    return () => listener.remove()
  }, [map, follow])

  return <div className={`${styles.map} ${styles.googleMap}`} ref={host} data-route-map tabIndex={0}
    onWheelCapture={() => { if (follow?.active) follow.onChange(false) }}>
    <div ref={canvas} className={styles.googleCanvas} />
    {failed && <p role="status" className={styles.tileNotice}>{t.map.tilesUnavailable}</p>}
    {map && <>
      <div className={styles.googleZoom}>
        {([1, -1] as const).map(step => {
          const label = step === 1 ? t.map.zoomIn : t.map.zoomOut
          return <button key={step} type="button" aria-label={label} title={label} onClick={() => {
            follow?.onChange(false)
            map.setZoom((map.getZoom() ?? defaultMapZoom) + step)
          }}>
            <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none"
              stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
              <path d={step === 1 ? 'M6 12h12m-6-6v12' : 'M6 12h12'} />
            </svg>
          </button>
        })}
      </div>
      <div className={styles.googleControls}>
        {pick ? <button type="button" onClick={() => {
          const point = map.getCenter()
          if (point) onPick(fromGoogle(point))
        }}>{pick === 'origin' ? t.map.confirmOrigin : t.map.confirmDestination}</button>
        : <>
          <button type="button" className={styles.recenter} title={frameLabel} aria-label={frameLabel} onClick={() => {
            follow?.onChange(false)
            if (positions?.length) setReset(value => value + 1)
            else map.moveCamera({ center, zoom: defaultMapZoom })
          }}>
            <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none"
              stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              {positions?.length
                ? <><path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5" /><path d="m8 15 3-5 2 3 3-4" /></>
                : <><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3" /></>}
            </svg>
          </button>
          {location && <button type="button" className={styles.recenter} aria-pressed={follow?.active}
            disabled={location.status === 'unavailable'} title={t.location.showMine} aria-label={t.location.showMine}
            onClick={() => {
              if (['denied', 'error', 'idle', 'slow'].includes(location.status)) location.retry()
              if (follow) follow.onChange(!follow.active)
              else if (fix) map.moveCamera({ center: toGoogle(fix), zoom: Math.max(16, map.getZoom() ?? 0) })
            }}>➤</button>}
        </>}
      </div>
      {pick && <svg className={styles.pickReticle} aria-hidden="true" viewBox="0 0 32 32">
        <path d="M16 2v8m0 12v8M2 16h8m12 0h8" /><circle cx="16" cy="16" r="8" />
      </svg>}
      {provisional && !pick && !itinerary && onAssign && <div className={styles.googleAssign}>
        {(['origin', 'destination'] as const).map(endpoint => <button key={endpoint} type="button" onClick={() => {
          onAssign(endpoint, provisional)
          setProvisional(null)
        }}>{endpoint === 'origin' ? t.planner.pickOrigin : t.planner.pickDestination}</button>)}
      </div>}
    </>}
  </div>
}
