import { divIcon } from 'leaflet'
import { Marker, Polyline, Tooltip, useMapEvents } from 'react-leaflet'
import type { Alternative, Endpoint, Point } from '../planner/types'

export type PlannerOverlay = {
  origin: Point | null
  destination: Point | null
  alternative: Alternative | null
  picking: Endpoint | null
}

const icons = {
  origin: divIcon({ className: 'planner-pin', html: '<span aria-hidden="true">O</span>', iconSize: [28, 28], iconAnchor: [14, 14] }),
  destination: divIcon({ className: 'planner-pin planner-pin-destination', html: '<span aria-hidden="true">D</span>', iconSize: [28, 28], iconAnchor: [14, 14] }),
}
const labels = ['Caminata de entrada', 'Buseta · recorrido histórico', 'Caminata de salida']

export function PlannerLayers({ overlay, onPick }: { overlay: PlannerOverlay; onPick: (point: Point) => void }) {
  useMapEvents({ click: event => {
    if (overlay.picking) onPick({ lat: event.latlng.lat, lon: event.latlng.lng })
  } })
  return <>
    {(['origin', 'destination'] as const).map(endpoint => {
      const point = overlay[endpoint]
      const label = endpoint === 'origin' ? 'Origen elegido' : 'Destino elegido'
      return point && <Marker key={endpoint} position={[point.lat, point.lon]} icon={icons[endpoint]} title={label} alt={label}>
        <Tooltip>{label}</Tooltip>
      </Marker>
    })}
    {overlay.alternative?.legs.map((leg, index) => <Polyline
      key={`${overlay.alternative!.id}-${index}`}
      className={`planner-leg planner-leg-${index}`}
      positions={leg.geometry.coordinates.map(([lon, lat]) => [lat, lon])}
      pathOptions={{ color: index === 1 ? '#0f766e' : '#6d28d9', weight: index === 1 ? 6 : 4, opacity: 1, ...(index === 1 ? {} : { dashArray: '7 7' }) }}
    ><Tooltip>{labels[index]} · {Math.round(leg.distance_m)} m</Tooltip></Polyline>)}
  </>
}
