import type { Messages } from '../i18n'
import type { Place } from './types'

export function placeLabel(place: Place, t: Messages): string {
  if (place.nearbyLabel) return t.planner.near(place.nearbyLabel)
  if (place.id === 'current-location') return t.planner.myLocation
  if (place.id.startsWith('map-')) return t.app.mapPoint
  return place.label
}
