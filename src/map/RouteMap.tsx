import { operatorFamily, operatorName } from '../data/routeOperators'
import { Button } from '@radix-ui/themes'
import { useEffect, useMemo, useState } from 'react'
import type { ReactElement } from 'react'
import { MapContainer, Polyline, useMap } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import type { HistoricalRoute } from '../data/types'
import { defaultMapCenter, defaultMapZoom, MapEffects, MapPickControl, RecenterMapControl } from './MapEffects'
import { PlannerLayers } from './PlannerLayers'
import type { PlannerOverlay } from './PlannerLayers'
import type { Point } from '../planner/types'
import { TileLayerStatus } from './TileLayerStatus'
import type { Basemap, MapAppearance } from './config'
import styles from '../components/RouteViewport.module.css'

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

export function RouteMap({ route, plannerOverlay, onPick = () => {}, basemap, appearance }: { route: HistoricalRoute | null; basemap: Basemap; appearance: MapAppearance; plannerOverlay?: PlannerOverlay; onPick?: (point: Point) => void }): ReactElement {
  const [fitRequest, setFitRequest] = useState(0)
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
        <strong>{isPlanner ? alternative ? 'Viaje sugerido' : 'Mapa de Duitama' : route ? `${route.id} · Recorrido histórico` : 'Recorrido histórico'}</strong>
        {plannerOverlay?.picking ? 'Toca el mapa o muévelo con las flechas y confirma su centro.'
          : alternative ? <div className={styles.legend} aria-label="Leyenda del viaje">
            <span data-leg="walk">A pie</span>
            {firstBus && <span data-operator-family={operatorFamily(firstBus)}>{firstBus.route_code} · {operatorName(firstBus)}</span>}
            {secondBus && <span data-leg="bus-two" data-operator-family={operatorFamily(secondBus)}>{secondBus.route_code} · {operatorName(secondBus)}</span>}
          </div>
          : isPlanner ? <span className={styles.mapLocation}>Boyacá, Colombia</span> : route ? `${route.from} → ${route.to}` : 'Sin recorrido para mostrar.'}
      </div>
      <div className={styles.toolbarActions}>
        {alternative && <a className={styles.resultsLink} href="#alternativas">Ver alternativas</a>}
        {(alternative || !isPlanner) && <Button className={styles.fit} size="2" variant="soft" type="button" disabled={!positions} onClick={() => setFitRequest(value => value + 1)}>
          <span className={styles.fitMark} aria-hidden="true" />
          {isPlanner ? 'Ver viaje completo' : 'Recentrar recorrido'}
        </Button>}
      </div>
    </div>
    <MapContainer center={defaultMapCenter} zoom={defaultMapZoom} className={styles.map} scrollWheelZoom={false}>
      <DesktopWheelZoom />
      <TileLayerStatus key={`${appearance}:${basemap.url}`} basemap={basemap} />
      {!plannerOverlay && positions && <Polyline className={family ? `historical-line operator-line-${family}` : 'historical-line'} positions={positions} pathOptions={{ weight: 5, opacity: 1 }} />}
      {plannerOverlay && <PlannerLayers overlay={plannerOverlay} onPick={onPick} />}
      {plannerOverlay?.picking && <MapPickControl picking={plannerOverlay.picking} onPick={onPick} />}
      {!plannerOverlay?.picking && <RecenterMapControl hasRoute={!!positions} onFit={() => setFitRequest(value => value + 1)} />}
      <MapEffects positions={positions} fitRequest={fitRequest} />
    </MapContainer>
  </>
}
