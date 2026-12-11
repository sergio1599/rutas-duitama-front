import { divIcon } from 'leaflet'
import { Circle, Marker } from 'react-leaflet'
import { useI18n } from '../i18n'
import type { Fix } from '../location/progress'
import { liveDotZIndexOffset } from './config'

const dotIcon = divIcon({ className: 'live-location-dot', iconSize: [18, 18], iconAnchor: [9, 9] })

// The marker pane keeps the dot above the route lines, and its offset above the A/B/1/2/D pins.
// The accuracy circle stays in the overlay pane, under the pins.
export function LiveLocationLayer({ fix }: { fix: Fix }) {
  const { t } = useI18n()
  const center: [number, number] = [fix.lat, fix.lon]
  return <>
    <Circle center={center} radius={fix.accuracy} interactive={false} className="live-location-accuracy" weight={1} />
    <Marker key={t.location.you} position={center} icon={dotIcon} zIndexOffset={liveDotZIndexOffset} keyboard={false} interactive={false} title={t.location.you} alt={t.location.you} />
  </>
}
