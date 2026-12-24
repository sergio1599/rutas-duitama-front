import { useEffect, useRef } from 'react'
import { useMap } from 'react-leaflet'
import styles from '../components/RouteViewport.module.css'
import { useI18n } from '../i18n'
import { insideCoverage } from '../location/geometry'
import type { Fix } from '../location/progress'
import type { LiveLocation, LocationStatus } from '../location/useLiveLocation'
import { canAnimateMap } from './MapEffects'

export type Follow = { active: boolean; onChange: (active: boolean) => void }

const centerZoom = 16
const followZoom = 17
const retryable: readonly LocationStatus[] = ['denied', 'error', 'idle', 'slow']

export function LocationControl({ location, follow }: { location: LiveLocation; follow: Follow | null }) {
  const map = useMap()
  const { t } = useI18n()
  const { status, fix, retry } = location
  // Without geolocation there is nothing to retry: the label explains it and the button does nothing.
  const unavailable = status === 'unavailable'
  const label = unavailable ? t.location.unavailable
    : status === 'denied' && !fix ? t.location.denied
    : status === 'error' && !fix ? t.location.error
    : follow ? follow.active ? t.location.following : t.location.follow
    : t.location.showMine
  return <button className={`leaflet-control ${styles.recenter} ${styles.locate}`} type="button" aria-label={label} title={label}
    aria-disabled={unavailable || undefined} aria-pressed={follow && !unavailable ? follow.active : undefined}
    data-follow={follow && !unavailable ? follow.active ? 'on' : 'off' : undefined}
    onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()} onClick={event => {
      event.stopPropagation()
      if (unavailable) return
      if (retryable.includes(status)) retry()
      if (follow) follow.onChange(!follow.active)
      else if (fix) map.setView([fix.lat, fix.lon], Math.max(map.getZoom(), centerZoom), { animate: canAnimateMap() })
    }}>
    <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
      <path d="M20 4 4 11l7 2 2 7 7-16Z" />
    </svg>
  </button>
}

// Keeps the user in view while following. Gestures (drag, pinch, wheel, zoom buttons) hand control back.
export function FollowCamera({ fix, follow }: { fix: Fix | null; follow: Follow }) {
  const map = useMap()
  const { active, onChange } = follow
  const onChangeRef = useRef(onChange)
  const zoomedForTrip = useRef(false)
  // Set before a zoom we start ourselves, so its zoomstart is not read as a gesture; zoomend clears it.
  const ownZoom = useRef(false)
  // A reading that arrived during that zoom: panning mid-zoom leaves the map off target, so it waits for zoomend.
  const pending = useRef<[number, number] | null>(null)

  useEffect(() => { onChangeRef.current = onChange }, [onChange])

  // Declared before the camera effect so a synchronous setView already finds its zoomend listener.
  useEffect(() => {
    if (!active) return
    const release = () => onChangeRef.current(false)
    const onZoomStart = () => { if (!ownZoom.current) release() }
    const onZoomEnd = () => {
      ownZoom.current = false
      const target = pending.current
      pending.current = null
      if (target) map.panTo(target, { animate: canAnimateMap() })
    }
    map.on('dragstart', release)
    map.on('zoomstart', onZoomStart)
    map.on('zoomend', onZoomEnd)
    return () => {
      // Follow turned off mid-zoom: its zoomend is no longer ours to wait for, so re-enabling pans at once.
      ownZoom.current = false
      pending.current = null
      map.off('dragstart', release)
      map.off('zoomstart', onZoomStart)
      map.off('zoomend', onZoomEnd)
    }
  }, [map, active])

  useEffect(() => {
    if (!active || !fix) return
    const target: [number, number] = [fix.lat, fix.lon]
    const animate = canAnimateMap()
    if (!zoomedForTrip.current) {
      zoomedForTrip.current = true
      ownZoom.current = map.getZoom() !== followZoom
      map.setView(target, followZoom, { animate })
    } else if (ownZoom.current) {
      pending.current = target
    } else {
      map.panTo(target, { animate })
    }
  }, [map, active, fix])

  return null
}

// Centers once per mount on the first reading inside coverage, unless a route or a trip already owns the camera.
export function InitialCentering({ fix, hasRoute, inTrip }: { fix: Fix | null; hasRoute: boolean; inTrip: boolean }) {
  const map = useMap()
  const done = useRef(false)
  useEffect(() => {
    if (done.current || !fix || !insideCoverage(fix)) return
    done.current = true
    if (!hasRoute && !inTrip) map.setView([fix.lat, fix.lon], centerZoom, { animate: canAnimateMap() })
  }, [map, fix, hasRoute, inTrip])
  return null
}
