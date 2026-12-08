import { useEffect } from 'react'
import { useMap } from 'react-leaflet'
import type { LatLng } from '../data/types'
import type { Endpoint, Point } from '../planner/types'

export function MapEffects({ positions, fitRequest }: { positions: readonly LatLng[] | null; fitRequest: number }) {
  const map = useMap()
  useEffect(() => {
    if (positions) map.fitBounds(positions.map(([lat, lng]) => [lat, lng]), { padding: [28, 28], animate: false })
  }, [map, positions, fitRequest])

  useEffect(() => {
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }))
    observer.observe(map.getContainer())
    return () => observer.disconnect()
  }, [map])
  return null
}

export function MapPickControl({ picking, onPick }: { picking: Endpoint; onPick: (point: Point) => void }) {
  const map = useMap()
  const label = picking === 'origin' ? 'origen' : 'destino'
  return <div className="planner-map-pick leaflet-top leaflet-right">
    <div className="leaflet-control" onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}>
      <button type="button" onClick={event => {
        event.stopPropagation()
        const center = map.getCenter()
        onPick({ lat: center.lat, lon: center.lng })
      }}>Confirmar centro del mapa como {label}</button>
    </div>
  </div>
}
