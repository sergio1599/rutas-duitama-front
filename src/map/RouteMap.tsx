import { operatorFamily, operatorName } from '../data/routeOperators'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { MapContainer, Polyline, useMap } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import type { HistoricalRoute } from '../data/types'
import { defaultMapCenter, defaultMapZoom, MapEffects, MapPickControl, RecenterMapControl } from './MapEffects'
import { LiveLocationLayer } from './LiveLocationLayer'
import { FollowCamera, InitialCentering, LocationControl } from './LocationControls'
import type { Follow } from './LocationControls'
import { PlannerLayers } from './PlannerLayers'
import type { PlannerOverlay } from './PlannerLayers'
import type { Endpoint, Point } from '../planner/types'
import { TileLayerStatus } from './TileLayerStatus'
import type { Basemap, MapAppearance } from './config'
import styles from '../components/RouteViewport.module.css'
import { useI18n } from '../i18n'
import type { LiveLocation } from '../location/useLiveLocation'
import { googlePlacesEnabled } from '../planner/googlePlaces'
import { GoogleRouteMap } from './GoogleRouteMap'

function DesktopWheelZoom() {
  const map = useMap()

  useEffect(() => {
    const desktopPointer = window.matchMedia?.('(min-width: 52rem) and (hover: hover) and (pointer: fine)')
    if (!desktopPointer) return

    const sync = () => {
      if (desktopPointer.matches) map.scrollWheelZoom.enable()
      else map.scrollWheelZoom.disable()
    }

    sync()
    desktopPointer.addEventListener('change', sync)
    return () => {
      desktopPointer.removeEventListener('change', sync)
      map.scrollWheelZoom.disable()
    }
  }, [map])

  return null
}

export function RouteMap({ route, plannerOverlay, onPick = () => {}, onAssign, basemap, appearance, location, follow = null, online = true }: { route: HistoricalRoute | null; basemap: Basemap; appearance: MapAppearance; plannerOverlay?: PlannerOverlay; onPick?: (point: Point) => void; onAssign?: (endpoint: Endpoint, point: Point) => void; location?: LiveLocation; follow?: Follow | null; online?: boolean }): ReactElement {
  const [fitRequest, setFitRequest] = useState(0)
  const inTrip = follow !== null
  const wasInTrip = useRef(inTrip)
  useEffect(() => {
    // Ending a trip hands the camera back to the route.
    if (wasInTrip.current && !inTrip) setFitRequest(value => value + 1)
    wasInTrip.current = inTrip
  }, [inTrip])
  const { t } = useI18n()
  const isPlanner = plannerOverlay !== undefined
  const alternative = plannerOverlay?.alternative
  const firstBus = alternative && ('first' in alternative ? alternative.first : alternative)
  const secondBus = alternative && 'second' in alternative ? alternative.second : null
  const family = route && operatorFamily({ route_code: route.id.split('-')[0] })
  const positions = useMemo(() => isPlanner
    ? alternative?.legs.flatMap(leg => leg.geometry.coordinates.map(([lon, lat]): [number, number] => [lat, lon])) ?? null
    : route?.positions.map(([lat, lng]): [number, number] => [lat, lng]) ?? null, [route, alternative, isPlanner])
  return <>
    <div className={styles.toolbar}>
      <div className={styles.caption}>
        <strong>{isPlanner ? alternative ? t.map.suggestedTrip : t.map.duitamaMap : route ? t.map.historicalRouteOf(route.id) : t.map.historicalRoute}</strong>
        {plannerOverlay?.picking ? t.map.pickHint
          : alternative ? <div className={styles.legend} aria-label={t.map.legend}>
            <span data-leg="walk">{t.map.walk}</span>
            {firstBus && <span data-operator-family={operatorFamily(firstBus)}>{firstBus.route_code} · {operatorName(firstBus)}</span>}
            {secondBus && <span data-leg="bus-two" data-operator-family={operatorFamily(secondBus)}>{secondBus.route_code} · {operatorName(secondBus)}</span>}
          </div>
          : isPlanner ? <span className={styles.mapLocation}>Boyacá, Colombia</span> : route ? `${route.from} → ${route.to}` : t.map.noRoute}
      </div>
      <div className={styles.toolbarActions}>
        {alternative && <a className={styles.resultsLink} href="#alternativas">{t.map.viewAlternatives}</a>}
      </div>
    </div>
    {googlePlacesEnabled && (online || isPlanner) ? <GoogleRouteMap appearance={appearance} positions={positions} family={family || null}
      overlay={plannerOverlay} onPick={onPick} onAssign={onAssign} location={location} follow={follow} fitRequest={fitRequest} />
    : <MapContainer center={defaultMapCenter} zoom={defaultMapZoom} className={styles.map} scrollWheelZoom={false}>
      <DesktopWheelZoom />
      <TileLayerStatus key={`${appearance}:${basemap.url}`} basemap={basemap} />
      {!plannerOverlay && positions && <Polyline className={family ? `historical-line operator-line-${family}` : 'historical-line'} positions={positions} pathOptions={{ weight: 5, opacity: 1 }} />}
      {plannerOverlay && <PlannerLayers overlay={plannerOverlay} onPick={onPick} onAssign={onAssign} />}
      {plannerOverlay?.picking && <MapPickControl picking={plannerOverlay.picking} onPick={onPick} />}
      {location?.fix && <LiveLocationLayer fix={location.fix} />}
      {!plannerOverlay?.picking && <RecenterMapControl hasRoute={!!positions} onFit={() => {
        // Framing the route ends follow mode, even when the fit does not change the zoom.
        follow?.onChange(false)
        setFitRequest(value => value + 1)
      }}>
        {location && <LocationControl location={location} follow={follow} />}
      </RecenterMapControl>}
      <MapEffects positions={positions} fitRequest={fitRequest} />
      {location && <InitialCentering fix={location.fix} hasRoute={!!positions} inTrip={inTrip} />}
      {location && follow && <FollowCamera fix={location.fix} follow={follow} />}
    </MapContainer>}
  </>
}
