import examples from '../../docs/contracts/direct-planner-v1/examples.json' with { type: 'json' }
import catalog from '../../public/data/catalog/catalog.json' with { type: 'json' }
import type { Alternative, Leg, PlanResult, Point, SuggestedPoint } from '../planner/types'

export function directOptions(result = structuredClone(examples.direct_responses[0]) as PlanResult) {
  return {
    ...result,
    outcome: result.outcome === 'no_direct' ? 'no_journey' : result.outcome,
    alternatives: result.alternatives.map(journey => ({ kind: 'direct' as const, journey })),
  }
}

// Geometry is synthetic. Route metadata and provenance use the bundled catalog.
export function mixedOptions(result?: PlanResult) {
  const direct = directOptions(result)
  const journey = direct.alternatives[0].journey
  const first = section(journey, { lat: 5.82624, lon: -73.034 }, { lat: 5.82649, lon: -73.034 })
  const entry = catalog.routes.find(route => route.id === 'A2-2')!
  const second = {
    ...section(journey, { lat: 5.82653, lon: -73.03395 }, { lat: 5.82678, lon: -73.034 }),
    pattern_id: entry.id,
    route_code: entry.route_code,
    direction: entry.direction,
    operator: entry.operator,
  }
  const makeLeg = (kind: Leg['kind'], distance_m: number, start: Point, end: Point, provenance: Leg['provenance']): Leg =>
    ({ kind, distance_m, geometry: { type: 'LineString', coordinates: [[start.lon, start.lat], [end.lon, end.lat]] }, provenance })
  return {
    ...direct,
    alternatives: [
      direct.alternatives[0],
      {
        kind: 'transfer' as const,
        id: 'fixture-transfer',
        first,
        second,
        legs: [
          makeLeg('walk', 28, examples.direct_request.origin, first.boarding.walking_endpoint, { provider: 'ors' }),
          makeLeg('bus', 30, first.boarding.position.point, first.alighting.position.point, journey.legs[1].provenance),
          makeLeg('walk', 8, first.alighting.walking_endpoint, second.boarding.walking_endpoint, { provider: 'ors' }),
          makeLeg('bus', 30, second.boarding.position.point, second.alighting.position.point, {
            pattern_id: entry.id, source_sha256: entry.source.sha256, geometry_sha256: entry.geometry?.sha256,
          }),
          makeLeg('walk', 26, second.alighting.walking_endpoint, examples.direct_request.destination, { provider: 'ors' }),
        ],
      },
    ] as const,
  }
}

function section(journey: Alternative, start: Point, end: Point) {
  const stop = (original: SuggestedPoint, point: Point, distance_m: number) => ({
    ...original,
    gap_m: 0,
    walking_endpoint: point,
    position: { ...original.position, point, distance_m },
  })
  return {
    pattern_id: journey.pattern_id,
    route_code: journey.route_code,
    direction: journey.direction,
    operator: journey.operator,
    operational_validity: journey.operational_validity,
    boarding: stop(journey.boarding, start, 0),
    alighting: stop(journey.alighting, end, 30),
  }
}
