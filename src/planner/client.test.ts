import { describe, expect, it, vi, afterEach } from 'vitest'
import examples from '../../docs/contracts/direct-planner-v1/examples.json'
import catalog from '../../public/data/catalog/catalog.json'
import { mixedOptions } from '../test/journeyFixtures'
import { planJourneyOptions, parseJourneyOptions, parsePlanResult, parsePlacesResult, searchPlaces } from './client'
afterEach(() => vi.unstubAllGlobals())
describe('planner boundary', () => {
  it('accepts the canonical backend response', () => expect(parsePlanResult(examples.direct_responses[0], examples.direct_request).alternatives).toHaveLength(1))
  it('rejects reversed GeoJSON coordinates against named endpoints', () => {
    const body = structuredClone(examples.direct_responses[0]); body.alternatives[0].legs[1].geometry.coordinates.reverse(); body.alternatives[0].legs[1].geometry.coordinates[0].reverse()
    expect(() => parsePlanResult(body, examples.direct_request)).toThrow()
  })
  it.each(['distance', 'flag', 'hash', 'provenance'])('rejects malformed %s', kind => {
    const body = structuredClone(examples.direct_responses[0])
    if (kind === 'distance') body.alternatives[0].legs[0].distance_m = Infinity
    if (kind === 'flag') Object.assign(body, { search_limited: 1 })
    if (kind === 'hash') body.catalog.sha256 = '0'.repeat(64)
    if (kind === 'provenance') body.alternatives[0].legs[1].provenance = { pattern_id: 'A1-1', source_sha256: '0'.repeat(64), geometry_sha256: '0'.repeat(64) }
    expect(() => parsePlanResult(body, examples.direct_request)).toThrow()
  })
  it('sanitizes provider errors', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({message:'secret address key'}), {status:503}))
    await expect(searchPlaces('Parque', new AbortController().signal)).rejects.toThrow('En el mapa')
  })
  it('retries the original address after a temporary service failure', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(examples.places_response)))
    vi.stubGlobal('fetch', fetch)
    const signal = new AbortController().signal
    await expect(searchPlaces('Carrera 18 # 12-45', signal)).resolves.toEqual(examples.places_response)
    expect(fetch.mock.calls.map(([, request]) => JSON.parse(request.body).query))
      .toEqual(['Carrera 18 # 12-45', 'Carrera 18 # 12-45'])
  })
  it('does not retry or substitute results when the service reaches its quota', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 429 }))
    vi.stubGlobal('fetch', fetch)
    await expect(searchPlaces('Éxito', new AbortController().signal)).rejects.toThrow('En el mapa')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('does not retry a cancelled search', async () => {
    const controller = new AbortController()
    const abort = new DOMException('Cancelled', 'AbortError')
    vi.stubGlobal('fetch', async () => { controller.abort(); throw abort })
    await expect(searchPlaces('Éxito', controller.signal)).rejects.toBe(abort)
  })
})
describe('combined journey options', () => {
  const mixed = mixedOptions()
  const [direct, transfer] = mixed.alternatives
  const directs = catalog.routes.filter(route => route.geometry).slice(0, 7).map(route => {
    const option = structuredClone(direct)
    Object.assign(option.journey, {
      id: `direct-${route.id}`,
      pattern_id: route.id,
      route_code: route.route_code,
      direction: route.direction,
      operator: route.operator,
    })
    option.journey.legs[1].provenance = {
      pattern_id: route.id,
      source_sha256: route.source.sha256 ?? undefined,
      geometry_sha256: route.geometry?.sha256,
    }
    return option
  })
  const transfers = Array.from({ length: 4 }, (_, index) => ({ ...transfer, id: `transfer-${index}` }))

  it('accepts six direct routes and three transfers in a single response', () => {
    const body = { ...mixed, alternatives: [...directs.slice(0, 6), ...transfers.slice(0, 3)] }
    expect(parseJourneyOptions(body, examples.direct_request)).toEqual(body)
  })

  it.each([['direct', directs], ['transfer', transfers]] as const)('rejects a response that exceeds the %s limit', (_, alternatives) => {
    expect(() => parseJourneyOptions({ ...mixed, alternatives }, examples.direct_request)).toThrow(/incompatible/)
  })

  it('keeps the legacy direct endpoint capped at three', () => {
    const body = { ...examples.direct_responses[0], alternatives: directs.slice(0, 4).map(option => option.journey) }
    expect(() => parsePlanResult(body, examples.direct_request)).toThrow(/incompatible/)
  })

  it('reports the walking request limit without exposing provider details', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({
      code: 'provider_rate_limited', message: 'secret address key',
    }), {status:429}))
    await expect(planJourneyOptions(examples.direct_request, new AbortController().signal)).rejects.toThrow(
      /^El servicio de caminatas alcanzó su límite de solicitudes\. Intenta más tarde\.$/,
    )
  })

  it('preserves the backend order of mixed results', () => {
    const mixed = mixedOptions()
    const body = { ...mixed, alternatives: [...mixed.alternatives].reverse() }
    expect(parseJourneyOptions(body, examples.direct_request)).toEqual(body)
  })

  it.each([
    ['wrong leg order', (body: ReturnType<typeof mixedOptions>) => { body.alternatives[1].legs[2].kind = 'bus' }],
    ['transfer walk over 300 m', (body: ReturnType<typeof mixedOptions>) => { body.alternatives[1].legs[2].distance_m = 301 }],
    ['middle walk unrelated to first alighting', (body: ReturnType<typeof mixedOptions>) => { body.alternatives[1].legs[2].geometry.coordinates[0][0] += 0.001 }],
    ['first boarding gap over 15 m', (body: ReturnType<typeof mixedOptions>) => { body.alternatives[1].first.boarding.gap_m = 15.1 }],
    ['gap inconsistent with the provider endpoint', (body: ReturnType<typeof mixedOptions>) => { body.alternatives[1].first.boarding.gap_m = 1 }],
    ['bus distance inconsistent with the section', (body: ReturnType<typeof mixedOptions>) => { body.alternatives[1].legs[3].distance_m += 1 }],
    ['catalog hash mismatch', (body: ReturnType<typeof mixedOptions>) => { body.catalog.sha256 = '0'.repeat(64) }],
    ['second pattern geometry mismatch', (body: ReturnType<typeof mixedOptions>) => { body.alternatives[1].legs[3].provenance.geometry_sha256 = '0'.repeat(64) }],
  ] as const)('rejects %s', (_, corrupt) => {
    const body = mixedOptions()
    corrupt(body)
    expect(() => parseJourneyOptions(body, examples.direct_request)).toThrow(/incompatible/)
  })
})
it.each(['root', 'catalog', 'alternative', 'suggested', 'position', 'point', 'endpoint', 'leg', 'geometry', 'bus provenance', 'walk provenance'])('rejects unexpected properties on %s', level => {
 const body = structuredClone(examples.direct_responses[0])
 const a = body.alternatives[0]
 const objects: Record<string, object> = { root: body, catalog: body.catalog, alternative: a, suggested: a.boarding, position: a.boarding.position, point: a.boarding.position.point, endpoint: a.boarding.walking_endpoint, leg: a.legs[0], geometry: a.legs[0].geometry, 'bus provenance': a.legs[1].provenance, 'walk provenance': a.legs[0].provenance }
 Object.assign(objects[level], { unexpected: true })
 expect(() => parsePlanResult(body, examples.direct_request)).toThrow('Respuesta incompatible')
})
it.each(['root', 'place', 'point'])('rejects unexpected places properties on %s', level => {
 const body = structuredClone(examples.places_response)
 const objects: Record<string, object> = {root: body, place: body.places[0], point: body.places[0].point}
 Object.assign(objects[level], {unexpected: true})
 expect(() => parsePlacesResult(body)).toThrow('Respuesta incompatible')
})
it('rejects query endpoint snapping beyond 15 m', () => {
 const body = structuredClone(examples.direct_responses[0])
 body.alternatives[0].legs[0].geometry.coordinates[0][1] += 0.0002
 expect(() => parsePlanResult(body, examples.direct_request)).toThrow()
})
it('accepts provider snapping up to 15 m at the original query endpoints', () => {
 const body=structuredClone(examples.direct_responses[0]);body.alternatives[0].legs[0].geometry.coordinates[0][1]+=0.00005
 expect(parsePlanResult(body,examples.direct_request).outcome).toBe('ready')
})
