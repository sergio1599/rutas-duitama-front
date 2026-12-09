import { useMemo, useRef, useState } from 'react'
import { TileLayer } from 'react-leaflet'
import type { Basemap } from './config'
import styles from '../components/RouteViewport.module.css'

export function TileLayerStatus({ basemap }: { basemap: Basemap }) {
  const [unavailable, setUnavailable] = useState(false)
  const batchFailed = useRef(false)
  const batchLoaded = useRef(false)
  const handlers = useMemo(() => ({
    loading: () => { batchFailed.current = false; batchLoaded.current = false },
    tileerror: () => { batchFailed.current = true; setUnavailable(true) },
    tileload: () => { batchLoaded.current = true },
    load: () => { if (batchLoaded.current && !batchFailed.current) setUnavailable(false) },
  }), [])
  return <>
    <TileLayer url={basemap.url} attribution={basemap.attribution} eventHandlers={handlers} />
    {basemap.labelsUrl && <TileLayer url={basemap.labelsUrl} className="map-contrast-labels" zIndex={2} />}
    {unavailable && <p role="note" className={styles.tileNotice}>Fondo del mapa no disponible. El recorrido histórico y su detalle siguen disponibles.</p>}
  </>
}
