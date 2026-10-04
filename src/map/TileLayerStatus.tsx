import { useMemo, useRef, useState } from 'react'
import { TileLayer } from 'react-leaflet'
import { TILE_ATTRIBUTION, TILE_URL } from './config'
import styles from '../components/RouteViewport.module.css'

export function TileLayerStatus() {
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
    <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} eventHandlers={handlers} />
    {unavailable && <p role="note" className={styles.tileNotice}>Fondo del mapa no disponible. El recorrido histórico y su detalle siguen disponibles.</p>}
  </>
}
