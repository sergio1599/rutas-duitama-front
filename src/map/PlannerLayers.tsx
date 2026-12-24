import { useState } from 'react'
import { operatorFamily } from '../data/routeOperators'
import { divIcon } from 'leaflet'
import { Marker, Polyline, Tooltip, useMapEvents, Popup } from 'react-leaflet'
import type { Alternative, Endpoint, Point, TransferAlternative } from '../planner/types'
import { useI18n } from '../i18n'
import type { Messages } from '../i18n'
import { stopPinZIndexOffset } from './config'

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

function itinerary(alternative: Alternative | TransferAlternative, { map: t }: Messages) {
  if ('first' in alternative) {
    const { first, second } = alternative
    return {
      stops: [
        { icon: icons.boarding, point: first.boarding.position.point, label: t.boardingOf(first.route_code) },
        { icon: icons.transferAlighting, point: first.alighting.position.point, label: t.transferAlightingOf(first.route_code) },
        { icon: icons.transferBoarding, point: second.boarding.position.point, label: t.transferBoardingOn(second.route_code) },
        { icon: icons.alighting, point: second.alighting.position.point, label: t.alightingOf(second.route_code) },
      ],
      labels: [t.walkIn, t.busHistorical(first.route_code), t.walkTransfer,
        t.busHistorical(second.route_code), t.walkOut],
    }
  }

  return {
    stops: [
      { icon: icons.boarding, point: alternative.boarding.position.point, label: t.boardingSuggested },
      { icon: icons.alighting, point: alternative.alighting.position.point, label: t.alightingSuggested },
    ],
    labels: [t.walkIn, t.busHistorical(alternative.route_code), t.walkOut],
  }
}

export function PlannerLayers({ overlay, onPick, onAssign }: {
  overlay: PlannerOverlay; onPick: (point: Point) => void; onAssign?: (endpoint: Endpoint, point: Point) => void
}) {
  const [provisional, setProvisional] = useState<Point | null>(null)
  useMapEvents({ click: event => {
    const target = event.originalEvent?.target
    if (target instanceof Element && target.closest('.leaflet-control, .leaflet-popup, [data-map-assign]')) return
    const point = { lat: event.latlng.lat, lon: event.latlng.lng }
    if (overlay.picking) {
      setProvisional(null)
      onPick(point)
    } else if (onAssign && !overlay.alternative) {
      setProvisional(point)
    }
  } })
  const { t } = useI18n()
  const alternative = overlay.alternative
  const mapJourney = alternative ? itinerary(alternative, t) : null
  return <>
    {provisional && !overlay.picking && !overlay.alternative && onAssign && <Popup
      position={[provisional.lat, provisional.lon]} eventHandlers={{ remove: () => setProvisional(null) }}>
      <div className="planner-map-assign">
        {(['origin', 'destination'] as const).map(endpoint =>
          <button key={endpoint} type="button" data-map-assign onClick={event => {
            event.stopPropagation()
            setProvisional(null)
            onAssign(endpoint, provisional)
          }}>{endpoint === 'origin' ? t.planner.pickOrigin : t.planner.pickDestination}</button>)}
      </div>
    </Popup>}
    {(['origin', 'destination'] as const).map(endpoint => {
      const point = overlay[endpoint]
      const label = endpoint === 'origin' ? t.map.originChosen : t.map.destinationChosen
      return point && <Marker key={endpoint} position={[point.lat, point.lon]} icon={icons[endpoint]} title={label} alt={label}>
        <Tooltip>{label}</Tooltip>
      </Marker>
    })}
    {alternative && mapJourney?.stops.map(({ icon, point, label }) =>
      <Marker key={`${alternative.id}-${label}`} position={[point.lat, point.lon]} icon={icon} title={label} alt={label} zIndexOffset={stopPinZIndexOffset}>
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
