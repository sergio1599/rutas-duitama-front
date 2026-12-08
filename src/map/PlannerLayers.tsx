import { operatorFamily } from '../data/routeOperators'
import { divIcon } from 'leaflet'
import { Marker, Polyline, Tooltip, useMapEvents } from 'react-leaflet'
import type { Alternative, Endpoint, Point, TransferAlternative } from '../planner/types'

export type PlannerOverlay = {
  origin: Point | null
  destination: Point | null
  alternative: Alternative | TransferAlternative | null
  picking: Endpoint | null
}

const icons = {
  origin: divIcon({ className: 'planner-pin', html: '<span aria-hidden="true">O</span>', iconSize: [28, 28], iconAnchor: [14, 14] }),
  destination: divIcon({ className: 'planner-pin planner-pin-destination', html: '<span aria-hidden="true">D</span>', iconSize: [28, 28], iconAnchor: [14, 14] }),
  boarding: divIcon({ className: 'planner-pin planner-pin-boarding', html: '<span aria-hidden="true">A</span>', iconSize: [28, 28], iconAnchor: [14, 28] }),
  alighting: divIcon({ className: 'planner-pin planner-pin-alighting', html: '<span aria-hidden="true">B</span>', iconSize: [28, 28], iconAnchor: [14, 0] }),
  transferAlighting: divIcon({ className: 'planner-pin planner-pin-transfer-alighting', html: '<span aria-hidden="true">1</span>', iconSize: [28, 28], iconAnchor: [14, 0] }),
  transferBoarding: divIcon({ className: 'planner-pin planner-pin-transfer-boarding', html: '<span aria-hidden="true">2</span>', iconSize: [28, 28], iconAnchor: [14, 28] }),
}

function itinerary(alternative: Alternative | TransferAlternative) {
  if ('first' in alternative) {
    const { first, second } = alternative
    return {
      stops: [
        { icon: icons.boarding, point: first.boarding.position.point, label: `Abordaje sugerido de la ruta ${first.route_code}` },
        { icon: icons.transferAlighting, point: first.alighting.position.point, label: `Descenso para transbordar de la ruta ${first.route_code}` },
        { icon: icons.transferBoarding, point: second.boarding.position.point, label: `Abordaje de transbordo en la ruta ${second.route_code}` },
        { icon: icons.alighting, point: second.alighting.position.point, label: `Descenso sugerido de la ruta ${second.route_code}` },
      ],
      labels: ['Caminata de entrada', `Buseta ${first.route_code} · recorrido histórico`, 'Caminata de transbordo',
        `Buseta ${second.route_code} · recorrido histórico`, 'Caminata de salida'],
    }
  }

  return {
    stops: [
      { icon: icons.boarding, point: alternative.boarding.position.point, label: 'Abordaje sugerido' },
      { icon: icons.alighting, point: alternative.alighting.position.point, label: 'Descenso sugerido' },
    ],
    labels: ['Caminata de entrada', `Buseta ${alternative.route_code} · recorrido histórico`, 'Caminata de salida'],
  }
}

export function PlannerLayers({ overlay, onPick }: { overlay: PlannerOverlay; onPick: (point: Point) => void }) {
  useMapEvents({ click: event => {
    if (overlay.picking) onPick({ lat: event.latlng.lat, lon: event.latlng.lng })
  } })
  const alternative = overlay.alternative
  const mapJourney = alternative ? itinerary(alternative) : null
  return <>
    {(['origin', 'destination'] as const).map(endpoint => {
      const point = overlay[endpoint]
      const label = endpoint === 'origin' ? 'Origen elegido' : 'Destino elegido'
      return point && <Marker key={endpoint} position={[point.lat, point.lon]} icon={icons[endpoint]} title={label} alt={label}>
        <Tooltip>{label}</Tooltip>
      </Marker>
    })}
    {alternative && mapJourney?.stops.map(({ icon, point, label }) =>
      <Marker key={`${alternative.id}-${label}`} position={[point.lat, point.lon]} icon={icon} title={label} alt={label} zIndexOffset={1000}>
        <Tooltip>{label}</Tooltip>
      </Marker>)}
    {alternative?.legs.map((leg, index) => {
      const bus = index === 3 && 'second' in alternative ? alternative.second : 'first' in alternative ? alternative.first : alternative
      const family = leg.kind === 'bus' && operatorFamily(bus)
      const pathOptions = leg.kind === 'walk'
        ? { color: '#6d28d9', weight: 4, dashArray: '7 7' }
        : { color: index === 1 ? '#0f766e' : '#a23224', weight: 6 }
      return <Polyline key={`${alternative.id}-${index}`}
        className={`planner-leg planner-leg-${index} ${leg.kind === 'walk' ? 'walk-line' : index === 1 ? 'bus-one-line' : 'bus-two-line'}${family ? ` operator-line-${family}` : ''}`}
        positions={leg.geometry.coordinates.map(([lon, lat]) => [lat, lon])}
        pathOptions={{ ...pathOptions, opacity: 1 }}>
        <Tooltip>{mapJourney?.labels[index]} · {Math.round(leg.distance_m)} m</Tooltip>
      </Polyline>
    })}
  </>
}
