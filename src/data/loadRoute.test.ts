import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { loadRoute, parseCandidate, RouteDataError } from './loadRoute'
import type { RouteId } from './types'

const SHA1 = '966c1b5d32a0963cd01659c3d645aa0d24c5286425411985e0af7fd67c38893b'
const SHA2 = '682224785c8e89c419a29c4dcc47b4e39fd1aece1c324e8c098c09134f605250'
const ref = 'https://api.openstreetmap.org/api/0.6/relation/6537685/19.json'

function candidate() {
  const provenance = {
    source_name: 'A3-1.geojson', source_sha256: SHA1,
    source_timestamp: '2016-10-01T18:56:02Z', license: 'OpenStreetMap contributors, ODbL 1.0',
    status: 'candidate', historical_candidate: true, operational_validity: 'unverified',
    evidence: {
      source_ref: ref, source_sha256: SHA1, order_sha256: 'a'.repeat(64),
      provenance: { operational_validity: 'unverified' },
      metadata: { operational_validity: 'unverified', license: 'OpenStreetMap contributors, ODbL 1.0', attribution_url: 'https://www.openstreetmap.org/copyright' },
    },
  }
  return {
    type: 'FeatureCollection', provenance,
    features: [{ type: 'Feature', properties: structuredClone(provenance), geometry: { type: 'LineString', coordinates: [[-73.04, 5.83], [-73.03, 5.84]] } }],
  }
}

describe('parseCandidate', () => {
  it('converts longitude/latitude and retains source attribution and historical labels', () => {
    expect(parseCandidate(candidate(), 'A3-1')).toEqual({
      id: 'A3-1', from: 'Cerro Pino', to: 'San Luis', operator: 'Tundama',
      positions: [[5.83, -73.04], [5.84, -73.03]], sourceTimestamp: '2016-10-01T18:56:02Z',
      sourceSha256: SHA1, license: 'OpenStreetMap contributors, ODbL 1.0', sourceRef: ref, operationalValidity: 'unverified',
    })
  })

  it.each([null, {}, { type: 'LineString' }])('rejects incompatible root %j', (input) => {
    expect(() => parseCandidate(input, 'A3-1')).toThrow(RouteDataError)
  })

  it.each(['empty', 'multiple', 'not-feature', 'not-line', 'missing-provenance', 'missing-properties'])('rejects %s structures', (scenario) => {
    const input = candidate()
    if (scenario === 'empty') input.features = []
    if (scenario === 'multiple') input.features.push(structuredClone(input.features[0]))
    if (scenario === 'not-feature') input.features[0].type = 'Other'
    if (scenario === 'not-line') input.features[0].geometry.type = 'Point'
    if (scenario === 'missing-provenance') Reflect.deleteProperty(input, 'provenance')
    if (scenario === 'missing-properties') Reflect.deleteProperty(input.features[0], 'properties')
    expect(() => parseCandidate(input, 'A3-1')).toThrow(RouteDataError)
  })

  it.each([[], [[-73, 5]], [[-73, 5], [NaN, 5]], [[-73, 5], [Infinity, 5]], [[-73, 5], [181, 5]], [[-73, 5], [-181, 5]], [[-73, 5], [-73, 91]], [[-73, 5], [-73, -91]], [[-73, 5], [-73]], [[-73, 5], ['-73', 5]], [[-73, 5], [null, 5]]].map((coordinates) => [coordinates]))('rejects invalid coordinates %j', (coordinates) => {
    const input = candidate()
    Reflect.set(input.features[0].geometry, 'coordinates', coordinates)
    expect(() => parseCandidate(input, 'A3-1')).toThrow(RouteDataError)
  })

  it('accepts coordinates at geographical boundaries', () => {
    const input = candidate()
    input.features[0].geometry.coordinates = [[-180, -90], [180, 90]]
    expect(parseCandidate(input, 'A3-1').positions).toEqual([[-90, -180], [90, 180]])
  })

  it.each(['provenance', 'properties'] as const)('validates every metadata field in %s', (location) => {
    const mutations = {
      status: 'needs_review', historical_candidate: false, operational_validity: 'verified',
      source_name: 'A3-2.geojson', source_sha256: SHA2, source_timestamp: 'yesterday', license: '',
    }
    for (const [field, value] of Object.entries(mutations)) {
      const input = candidate()
      const metadata = location === 'provenance' ? input.provenance : input.features[0].properties
      Reflect.set(metadata, field, value)
      expect(() => parseCandidate(input, 'A3-1'), `${location}.${field}`).toThrow(RouteDataError)
    }
  })

  it.each(['2016-02-30T18:56:02Z', '2016-13-01T18:56:02Z', '2016-10-01', ''])('rejects invalid or incomplete source date %s', (date) => {
    const input = candidate()
    input.provenance.source_timestamp = input.features[0].properties.source_timestamp = date
    expect(() => parseCandidate(input, 'A3-1')).toThrow(RouteDataError)
  })

  it.each(['provenance', 'properties'] as const)('rejects missing or incompatible evidence in %s', (location) => {
    const inputs = [candidate(), candidate(), candidate(), candidate(), candidate()]
    const metadata = inputs.map((input) => location === 'provenance' ? input.provenance : input.features[0].properties)
    Reflect.deleteProperty(metadata[0], 'evidence')
    metadata[1].evidence.source_ref = 'http://example.com/evidence'
    metadata[2].evidence.source_ref = 'not a url'
    metadata[3].evidence.source_sha256 = SHA2
    metadata[4].evidence.provenance.operational_validity = 'verified'
    for (const input of inputs) expect(() => parseCandidate(input, 'A3-1')).toThrow(RouteDataError)
  })

  it('rejects contradictory source references and attribution', () => {
    const input = candidate()
    input.features[0].properties.evidence.source_ref = 'https://example.com/another-source'
    expect(() => parseCandidate(input, 'A3-1')).toThrow(RouteDataError)
    const attribution = candidate()
    attribution.features[0].properties.license = 'Other license'
    expect(() => parseCandidate(attribution, 'A3-1')).toThrow(RouteDataError)
  })

  it.each(['order_sha256', 'license', 'attribution_url'])('rejects contradictory nested evidence %s', (field) => {
    const input = candidate()
    const evidence = input.features[0].properties.evidence
    if (field === 'order_sha256') evidence.order_sha256 = 'b'.repeat(64)
    if (field === 'license') evidence.metadata.license = 'Other license'
    if (field === 'attribution_url') evidence.metadata.attribution_url = 'https://example.com/copyright'
    expect(() => parseCandidate(input, 'A3-1')).toThrow(RouteDataError)
  })

  it('accepts equal audit evidence when JSON object keys have a different order', () => {
    const input = candidate()
    const evidence = input.features[0].properties.evidence
    Reflect.set(evidence, 'metadata', Object.fromEntries(Object.entries(evidence.metadata).reverse()))
    Reflect.set(input.features[0].properties, 'evidence', Object.fromEntries(Object.entries(evidence).reverse()))
    expect(parseCandidate(input, 'A3-1').positions).toEqual([[5.83, -73.04], [5.84, -73.03]])
  })

  it.each([['A3-1', 108, 'Cerro Pino', 'San Luis', SHA1], ['A3-2', 102, 'San Luis', 'Cerro Pino', SHA2]] as const)('reads the bundled candidate %s without backend access', (id, count, from, to, hash) => {
    const input: unknown = JSON.parse(readFileSync(`public/data/a3/${id}-candidate.geojson`, 'utf8'))
    const route = parseCandidate(input, id)
    expect(route.positions).toHaveLength(count)
    expect(route).toMatchObject({ id, from, to, sourceSha256: hash, operationalValidity: 'unverified' })
    expect(route.license).toContain('ODbL')
    expect(route.sourceRef).toMatch(/^https:\/\/api.openstreetmap.org\//)
    expect(() => parseCandidate(input, (id === 'A3-1' ? 'A3-2' : 'A3-1') as RouteId)).toThrow(RouteDataError)
  })
})

describe('loadRoute', () => {
  it.each([['/piloto/', '/piloto/data/a3/A3-1-candidate.geojson'], ['/piloto', '/piloto/data/a3/A3-1-candidate.geojson'], ['/', '/data/a3/A3-1-candidate.geojson']])('loads valid data under base %s', async (baseUrl, expectedUrl) => {
    let requested: unknown
    const fetchImpl: typeof fetch = async (url) => { requested = url; return new Response(JSON.stringify(candidate())) }
    const route = await loadRoute('A3-1', { baseUrl, fetchImpl })
    expect(requested).toBe(expectedUrl)
    expect(route.positions[0]).toEqual([5.83, -73.04])
  })

  it('uses the Vite base by default', async () => {
    let requested: unknown
    await loadRoute('A3-1', { fetchImpl: async (url) => { requested = url; return new Response(JSON.stringify(candidate())) } })
    expect(requested).toBe(`${import.meta.env.BASE_URL}data/a3/A3-1-candidate.geojson`)
  })

  it('rejects non-successful HTTP responses', async () => {
    await expect(loadRoute('A3-1', { fetchImpl: async () => new Response('missing', { status: 404 }) })).rejects.toThrow(RouteDataError)
  })

  it('identifies invalid JSON', async () => {
    await expect(loadRoute('A3-1', { fetchImpl: async () => new Response('not json') })).rejects.toThrow(RouteDataError)
  })

  it('propagates AbortSignal and preserves cancellation', async () => {
    const controller = new AbortController()
    const abort = new DOMException('Cancelled', 'AbortError')
    let suppliedSignal: AbortSignal | null | undefined
    const fetchImpl: typeof fetch = async (_url, init) => { suppliedSignal = init?.signal; throw abort }
    await expect(loadRoute('A3-1', { signal: controller.signal, fetchImpl })).rejects.toBe(abort)
    expect(suppliedSignal).toBe(controller.signal)
  })

  it('rejects incompatible JSON from HTTP', async () => {
    await expect(loadRoute('A3-1', { fetchImpl: async () => new Response('null') })).rejects.toThrow(RouteDataError)
  })
})

describe('verify-data script', () => {
  it('accepts the bundled original bytes', () => {
    const result = spawnSync(process.execPath, ['scripts/verify-data.mjs'], { encoding: 'utf8' })
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('A3-1')
    expect(result.stdout).toContain('A3-2')
  })

  it.each(['bytes', 'source', 'timestamp', 'license'])('fails when %s no longer matches the audit', (change) => {
    const folder = mkdtempSync(join(tmpdir(), 'a3-verification-'))
    try {
      mkdirSync(join(folder, 'scripts'))
      mkdirSync(join(folder, 'public/data'), { recursive: true })
      cpSync('scripts/verify-data.mjs', join(folder, 'scripts/verify-data.mjs'))
      cpSync('public/data/a3', join(folder, 'public/data/a3'), { recursive: true })
      const file = join(folder, 'public/data/a3/A3-1-candidate.geojson')
      if (change === 'bytes') writeFileSync(file, readFileSync(file, 'utf8') + '\n')
      else {
        const manifestFile = join(folder, 'public/data/a3/manifest.json')
        const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'))
        if (change === 'source') manifest.routes['A3-1'].source_sha256 = SHA2
        if (change === 'timestamp') manifest.routes['A3-1'].source_timestamp = '2026-10-03T00:00:00Z'
        if (change === 'license') manifest.routes['A3-1'].license = 'Other license'
        writeFileSync(manifestFile, JSON.stringify(manifest))
      }
      const result = spawnSync(process.execPath, [join(folder, 'scripts/verify-data.mjs')], { encoding: 'utf8', cwd: folder })
      expect(result.status).not.toBe(0)
      expect(result.stderr).toContain('A3-1')
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })
})
