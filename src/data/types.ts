// Identities become usable only after catalog validation.
export type RouteId = string
export type CatalogEntry = {
  id: RouteId
  route_code: string
  direction: 1 | 2
  from: string | null
  to: string | null
  operator: string | null
  status: 'candidate' | 'needs_review'
  reasons: string[]
  source: { name: string; sha256: string | null; timestamp: string | null; license: string | null }
  operational_validity: 'unverified'
  geometry: { file: string; sha256: string } | null
}
export type HistoricalCatalog = {
  schema_version: 1
  source: { repository: string; commit: string }
  routes: CatalogEntry[]
}
export type LatLng = readonly [number, number]

export type HistoricalRoute = {
  id: RouteId
  from: string
  to: string
  operator: string
  positions: readonly LatLng[]
  sourceTimestamp: string | null
  sourceSha256: string | null
  license: string | null
  sourceRef: string
  operationalValidity: 'unverified'
}
