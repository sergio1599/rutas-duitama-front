import { useMemo, useState } from 'react'
import type { ReactElement } from 'react'
import { MapContainer, Polyline } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import type { HistoricalRoute } from '../data/types'
import { MapEffects, MapPickControl } from './MapEffects'
import { PlannerLayers } from './PlannerLayers'
import type { PlannerOverlay } from './PlannerLayers'
import type { Point } from '../planner/types'
import { TileLayerStatus } from './TileLayerStatus'
import styles from '../components/RouteViewport.module.css'

export function RouteMap({ route, plannerOverlay, onPick = () => {} }: { route: HistoricalRoute | null; plannerOverlay?: PlannerOverlay; onPick?: (point: Point) => void }): ReactElement {
  const [fitRequest, setFitRequest] = useState(0)
  const isPlanner = plannerOverlay !== undefined
  const alternative = plannerOverlay?.alternative
  const positions = useMemo(() => isPlanner
    ? alternative?.legs.flatMap(leg => leg.geometry.coordinates.map(([lon, lat]): [number, number] => [lat, lon])) ?? null
    : route?.positions.map(([lat, lng]): [number, number] => [lat, lng]) ?? null, [route, alternative, isPlanner])
  return <>
    <div className={styles.toolbar}>
      <p className={styles.caption}><strong>{plannerOverlay ? 'Viaje directo sugerido' : route ? `${route.id} · Recorrido histórico` : 'Recorrido histórico'}</strong>{plannerOverlay ? plannerOverlay.picking ? 'Toca el mapa o muévelo con las flechas y confirma su centro.' : 'Caminatas discontinuas · buseta en línea continua.' : route ? `${route.from} → ${route.to}` : 'Sin recorrido para mostrar.'}</p>
      <button className={styles.fit} type="button" disabled={!positions} onClick={() => setFitRequest(value => value + 1)}>{plannerOverlay ? 'Ver viaje completo' : 'Ver recorrido completo'}</button>
    </div>
    <MapContainer center={[5.825, -73.035]} zoom={13} className={styles.map} scrollWheelZoom={false}>
      <TileLayerStatus />
      {!plannerOverlay && positions && <Polyline positions={positions} pathOptions={{ color: '#0f766e', weight: 5, opacity: 1 }} />}
      {plannerOverlay && <PlannerLayers overlay={plannerOverlay} onPick={onPick} />}
      {plannerOverlay?.picking && <MapPickControl picking={plannerOverlay.picking} onPick={onPick} />}
      <MapEffects positions={positions} fitRequest={fitRequest} />
    </MapContainer>
  </>
}
