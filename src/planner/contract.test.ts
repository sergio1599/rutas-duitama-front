import { describe, expect, it } from 'vitest'
import examples from '../../docs/contracts/direct-planner-v1/examples.json'
import history from '../../docs/contracts/direct-planner-v1/historical-examples.json'
import openapi from '../../docs/contracts/direct-planner-v1/openapi.json'
import options from '../../docs/contracts/direct-planner-v1/options-examples.json'
import { parseJourneyOptions, parsePlanResult, parsePlacesResult, parseReverseResult } from './client'

describe('shared backend wire contract', () => {
  it.each(examples.reverse_responses)('accepts approximate or absent nearby labels', body => {
    expect(parseReverseResult(body)).toEqual(body)
    expect(() => parseReverseResult({...body, point:{lat:5.82,lon:-73.03}})).toThrow()
    expect(() => parseReverseResult({...body, approximate:false})).toThrow()
  })
  it.each(examples.direct_responses)('accepts the documented $outcome service outcome', body => {
    expect(parsePlanResult(body, examples.direct_request)).toEqual(body)
  })
  it.each(options.options_responses)('accepts the documented combined $outcome outcome', body => {
    expect(parseJourneyOptions(body, options.options_request)).toEqual(body)
  })
  it('accepts places and documents strict schemas and service errors', () => {
    expect(parsePlacesResult(examples.places_response)).toEqual(examples.places_response)
    for (const schema of Object.values(openapi.components.schemas)) {
      if (schema.type === 'object') expect(schema.additionalProperties).toBe(false)
    }
    expect(examples.errors.map(e => e.status)).toEqual([422, 503, 504])
  })
  it.each([history.historical_clip, history.repeated_occurrence])('accepts audited $pattern_id clips with catalog provenance', fixture => {
    expect(parsePlanResult(fixture.response, fixture.query)).toEqual(fixture.response)
  })
  it('preserves distinct chainages at a real repeated B2-1 vertex', () => {
    const fixture = history.repeated_occurrence
    const a = parsePlanResult(fixture.response, fixture.query).alternatives[0]
    expect(a.boarding.position.point).toEqual(a.alighting.position.point)
    expect(a.alighting.position.distance_m).toBeGreaterThan(a.boarding.position.distance_m)
    expect(a.legs[1].geometry.coordinates.length).toBeGreaterThan(2)
  })
})
