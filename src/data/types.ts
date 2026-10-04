export type RouteId = 'A3-1' | 'A3-2'
export type LatLng = readonly [number, number]

export type HistoricalRoute = {
  id: RouteId
  from: string
  to: string
  operator: string
  positions: readonly LatLng[]
  sourceTimestamp: string
  sourceSha256: string
  license: string
  sourceRef: string
  operationalValidity: 'unverified'
}
