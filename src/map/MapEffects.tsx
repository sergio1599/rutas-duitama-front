import { useEffect } from 'react'
import { useMap } from 'react-leaflet'
import type { LatLng } from '../data/types'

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
