export type Point = { lat: number; lon: number }
export type Place = { id: string; label: string; point: Point; nearbyLabel?: string }
export type PlacesResult = { schema_version: 1; places: Place[] }
export type DirectQuery = { origin: Point; destination: Point; max_walk_m: number }
export type Position = { segment_index: number; fraction: number; distance_m: number; point: Point }
export type SuggestedPoint = { kind: 'suggested'; position: Position; gap_m: number; walking_endpoint: Point; stopping_validity: 'unverified'; access_validity: 'unverified' }
export type Leg = { kind: 'walk' | 'bus'; distance_m: number; geometry: { type: 'LineString'; coordinates: [number, number][] }; provenance: { provider?: string; pattern_id?: string; source_sha256?: string; geometry_sha256?: string } }
export type BusSection = { pattern_id: string; route_code: string; direction: 1 | 2; operator: string | null; boarding: SuggestedPoint; alighting: SuggestedPoint; operational_validity: 'unverified' }
export type Alternative = BusSection & { id: string; legs: [Leg, Leg, Leg] }
export type PlanResult = { schema_version: 1; catalog: { sha256: string; source_commit: string }; outcome: 'ready' | 'no_direct' | 'outside_coverage' | 'points_too_close'; alternatives: Alternative[]; search_limited: boolean; provider_incomplete: boolean; operational_validity: 'unverified' }
export type TransferAlternative = { kind: 'transfer'; id: string; first: BusSection; second: BusSection; legs: [Leg, Leg, Leg, Leg, Leg] }
export type JourneyOption = { kind: 'direct'; journey: Alternative } | TransferAlternative
export type JourneyOptionsResult = Omit<PlanResult, 'outcome' | 'alternatives'> & {
  outcome: Exclude<PlanResult['outcome'], 'no_direct'> | 'no_journey'
  alternatives: JourneyOption[]
}
export function optionJourney(option: JourneyOption): Alternative | TransferAlternative {
  return option.kind === 'direct' ? option.journey : option
}
export type Endpoint = 'origin' | 'destination'
