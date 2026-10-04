import { useMemo, useState } from 'react'
import type { ReactElement } from 'react'
import { MapContainer, Polyline } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import type { HistoricalRoute } from '../data/types'
import { MapEffects } from './MapEffects'
import { TileLayerStatus } from './TileLayerStatus'
import styles from '../components/RouteViewport.module.css'

export function RouteMap({ route }: { route: HistoricalRoute | null }): ReactElement {
  const [fitRequest, setFitRequest] = useState(0)
  const positions = useMemo(() => route?.positions.map(([lat, lng]): [number, number] => [lat, lng]) ?? null, [route])
  return <>
    <div className={styles.toolbar}>
      <p className={styles.caption}><strong>{route ? `${route.id} · Recorrido histórico` : 'Recorrido histórico'}</strong>{route ? `${route.from} → ${route.to}` : 'Sin recorrido para mostrar.'}</p>
      <button className={styles.fit} type="button" disabled={!route} onClick={() => setFitRequest(value => value + 1)}>Ver recorrido completo</button>
    </div>
    <MapContainer center={[5.825, -73.035]} zoom={13} className={styles.map} scrollWheelZoom={false}>
      <TileLayerStatus />
      {positions && <Polyline positions={positions} pathOptions={{ color: '#0f766e', weight: 5, opacity: 1 }} />}
      <MapEffects positions={positions} fitRequest={fitRequest} />
    </MapContainer>
  </>
}
