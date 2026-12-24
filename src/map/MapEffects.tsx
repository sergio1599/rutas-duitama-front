import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { DomEvent } from 'leaflet'
import { useMap } from 'react-leaflet'
import type { LatLng } from '../data/types'
import type { Endpoint, Point } from '../planner/types'
import styles from '../components/RouteViewport.module.css'
import { useI18n } from '../i18n'

export const defaultMapCenter: [number, number] = [5.825, -73.035]
export const defaultMapZoom = 13

export function canAnimateMap() {
  return !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
}

export function RecenterMapControl({ hasRoute, onFit, children }: { hasRoute: boolean; onFit: () => void; children?: ReactNode }) {
  const map = useMap()
  const { t } = useI18n()
  return <div className="leaflet-top leaflet-right">
    <button className={`leaflet-control ${styles.recenter}`} type="button" aria-label={t.map.center} title={t.map.center}
      onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()} onClick={event => {
        event.stopPropagation()
        if (hasRoute) onFit()
        else map.setView(defaultMapCenter, defaultMapZoom, { animate: canAnimateMap() })
      }}>
      <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
        <circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3" />
      </svg>
    </button>
    {children}
  </div>
}

export function MapEffects({ positions, fitRequest }: { positions: readonly LatLng[] | null; fitRequest: number }) {
  const map = useMap()
  const previousFitRequest = useRef(fitRequest)
  useEffect(() => {
    const animate = fitRequest !== previousFitRequest.current && canAnimateMap()
    previousFitRequest.current = fitRequest
    if (positions) map.fitBounds(positions.map(([lat, lng]) => [lat, lng]), { padding: [28, 28], animate })
  }, [map, positions, fitRequest])

  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }))
    observer.observe(map.getContainer())
    return () => observer.disconnect()
  }, [map])
  return null
}

function isolateMapPickControl(element: HTMLDivElement | null) {
  if (!element) return
  DomEvent.disableClickPropagation(element)
  DomEvent.disableScrollPropagation(element)
  return () => { DomEvent.off(element) }
}

export function MapPickControl({ picking, onPick }: { picking: Endpoint; onPick: (point: Point) => void }) {
  const map = useMap()
  const { t } = useI18n()
  return <>
    <svg className={styles.pickReticle} aria-hidden="true" viewBox="0 0 32 32">
      <path d="M16 2v8m0 12v8M2 16h8m12 0h8" />
      <circle cx="16" cy="16" r="8" />
    </svg>
    <div className="planner-map-pick leaflet-top leaflet-right">
      <div className="leaflet-control" ref={isolateMapPickControl}>
        <button type="button" onClick={() => {
          const center = map.getCenter()
          onPick({ lat: center.lat, lon: center.lng })
        }}>{picking === 'origin' ? t.map.confirmOrigin : t.map.confirmDestination}</button>
      </div>
    </div>
  </>
}
