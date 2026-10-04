import { describe, expect, it, vi, afterEach } from 'vitest'
import examples from '../../docs/contracts/direct-planner-v1/examples.json'
import { parsePlanResult, searchPlaces } from './client'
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
    await expect(searchPlaces('Parque', new AbortController().signal)).rejects.toThrow('Proveedor no disponible')
  })
})
it('accepts provider snapping up to 15 m at the original query endpoints', () => {
 const body=structuredClone(examples.direct_responses[0]);body.alternatives[0].legs[0].geometry.coordinates[0][1]+=0.00005
 expect(parsePlanResult(body,examples.direct_request).outcome).toBe('ready')
})
