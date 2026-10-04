import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash, webcrypto } from 'node:crypto'
import { beforeEach, vi } from 'vitest'
import { parseCatalog } from './catalog'
import type { CatalogEntry } from './types'
import { verifyData } from '../../scripts/verify-data.mjs'
beforeEach(() => vi.stubGlobal('crypto', webcrypto))
import { describe, expect, it } from 'vitest'
import { loadRoute, parseCandidate, RouteDataError } from './loadRoute'


const SHA1 = '966c1b5d32a0963cd01659c3d645aa0d24c5286425411985e0af7fd67c38893b'
const SHA2 = '682224785c8e89c419a29c4dcc47b4e39fd1aece1c324e8c098c09134f605250'
const ref = 'https://api.openstreetmap.org/api/0.6/relation/6537685/19.json'

function candidate() {
  const provenance = {
    route_id: 'A3-1', route_code: 'A3', direction: 1,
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

function entry(id = 'A3-1', data = candidate()): CatalogEntry {
  return { id, route_code: id.split('-')[0], direction: id.endsWith('-1') ? 1 : 2,
    from: 'Cerro Pino', to: 'San Luis', operator: 'Tundama', status: 'candidate', reasons: [],
    source: { name: `${id}.geojson`, sha256: id === 'A3-1' ? SHA1 : SHA2, timestamp: '2016-10-01T18:56:02Z', license: data.provenance.license },
    operational_validity: 'unverified', geometry: { file: `${id}-candidate.geojson`, sha256: createHash('sha256').update(JSON.stringify(data)).digest('hex') } }
}
const productionCatalog = parseCatalog(JSON.parse(readFileSync('public/data/catalog/catalog.json', 'utf8')))

describe('parseCandidate', () => {
  it('accepts equal null declarations in both provenance locations', () => {
    const input = candidate()
    for (const metadata of [input.provenance, input.features[0].properties]) {
      Reflect.set(metadata, 'source_timestamp', null)
      Reflect.set(metadata, 'license', null)
    }
    const selected = entry('A3-1', input)
    selected.source.timestamp = selected.source.license = null
    expect(parseCandidate(input, selected)).toMatchObject({ sourceTimestamp: null, license: null })
  })
  it('converts longitude/latitude and retains source attribution and historical labels', () => {
    expect(parseCandidate(candidate(), entry())).toEqual({
      id: 'A3-1', from: 'Cerro Pino', to: 'San Luis', operator: 'Tundama',
      positions: [[5.83, -73.04], [5.84, -73.03]], sourceTimestamp: '2016-10-01T18:56:02Z',
      sourceSha256: SHA1, license: 'OpenStreetMap contributors, ODbL 1.0', sourceRef: ref, operationalValidity: 'unverified',
    })
  })

  it.each([null, {}, { type: 'LineString' }])('rejects incompatible root %j', (input) => {
    expect(() => parseCandidate(input, entry())).toThrow(RouteDataError)
  })

  it.each(['empty', 'multiple', 'not-feature', 'not-line', 'missing-provenance', 'missing-properties'])('rejects %s structures', (scenario) => {
    const input = candidate()
    if (scenario === 'empty') input.features = []
    if (scenario === 'multiple') input.features.push(structuredClone(input.features[0]))
    if (scenario === 'not-feature') input.features[0].type = 'Other'
    if (scenario === 'not-line') input.features[0].geometry.type = 'Point'
    if (scenario === 'missing-provenance') Reflect.deleteProperty(input, 'provenance')
    if (scenario === 'missing-properties') Reflect.deleteProperty(input.features[0], 'properties')
    expect(() => parseCandidate(input, entry())).toThrow(RouteDataError)
  })

  it.each([[], [[-73, 5]], [[-73, 5], [NaN, 5]], [[-73, 5], [Infinity, 5]], [[-73, 5], [181, 5]], [[-73, 5], [-181, 5]], [[-73, 5], [-73, 91]], [[-73, 5], [-73, -91]], [[-73, 5], [-73]], [[-73, 5], ['-73', 5]], [[-73, 5], [null, 5]]].map((coordinates) => [coordinates]))('rejects invalid coordinates %j', (coordinates) => {
    const input = candidate()
    Reflect.set(input.features[0].geometry, 'coordinates', coordinates)
    expect(() => parseCandidate(input, entry())).toThrow(RouteDataError)
  })

  it('accepts coordinates at geographical boundaries', () => {
    const input = candidate()
    input.features[0].geometry.coordinates = [[-180, -90], [180, 90]]
    expect(parseCandidate(input, entry()).positions).toEqual([[-90, -180], [90, 180]])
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
      expect(() => parseCandidate(input, entry()), `${location}.${field}`).toThrow(RouteDataError)
    }
  })

  it.each(['2016-02-30T18:56:02Z', '2016-13-01T18:56:02Z', '2016-10-01', ''])('rejects invalid or incomplete source date %s', (date) => {
    const input = candidate()
    input.provenance.source_timestamp = input.features[0].properties.source_timestamp = date
    expect(() => parseCandidate(input, entry())).toThrow(RouteDataError)
  })

  it.each(['provenance', 'properties'] as const)('rejects missing or incompatible evidence in %s', (location) => {
    const inputs = [candidate(), candidate(), candidate(), candidate(), candidate()]
    const metadata = inputs.map((input) => location === 'provenance' ? input.provenance : input.features[0].properties)
    Reflect.deleteProperty(metadata[0], 'evidence')
    metadata[1].evidence.source_ref = 'http://example.com/evidence'
    metadata[2].evidence.source_ref = 'not a url'
    metadata[3].evidence.source_sha256 = SHA2
    metadata[4].evidence.provenance.operational_validity = 'verified'
    for (const input of inputs) expect(() => parseCandidate(input, entry())).toThrow(RouteDataError)
  })

  it('rejects contradictory source references and attribution', () => {
    const input = candidate()
    input.features[0].properties.evidence.source_ref = 'https://example.com/another-source'
    expect(() => parseCandidate(input, entry())).toThrow(RouteDataError)
    const attribution = candidate()
    attribution.features[0].properties.license = 'Other license'
    expect(() => parseCandidate(attribution, entry())).toThrow(RouteDataError)
  })

  it.each(['order_sha256', 'license', 'attribution_url'])('rejects contradictory nested evidence %s', (field) => {
    const input = candidate()
    const evidence = input.features[0].properties.evidence
    if (field === 'order_sha256') evidence.order_sha256 = 'b'.repeat(64)
    if (field === 'license') evidence.metadata.license = 'Other license'
    if (field === 'attribution_url') evidence.metadata.attribution_url = 'https://example.com/copyright'
    expect(() => parseCandidate(input, entry())).toThrow(RouteDataError)
  })

  it('accepts equal audit evidence when JSON object keys have a different order', () => {
    const input = candidate()
    const evidence = input.features[0].properties.evidence
    Reflect.set(evidence, 'metadata', Object.fromEntries(Object.entries(evidence.metadata).reverse()))
    Reflect.set(input.features[0].properties, 'evidence', Object.fromEntries(Object.entries(evidence).reverse()))
    expect(parseCandidate(input, entry()).positions).toEqual([[5.83, -73.04], [5.84, -73.03]])
  })

  it.each([['A3-1', 108, 'Cerro Pino', 'San Luis'], ['A3-2', 102, 'San Luis', 'Cerro Pino']] as const)('reads the bundled candidate %s without backend access', (id, count, from, to) => {
    const input: unknown = JSON.parse(readFileSync(`public/data/catalog/${id}-candidate.geojson`, 'utf8'))
    const route = parseCandidate(input, productionCatalog.routes.find(entry => entry.id === id)!)
    expect(route.positions).toHaveLength(count)
    expect(route).toMatchObject({ id, from, to, sourceSha256: productionCatalog.routes.find(entry => entry.id === id)!.source.sha256, operationalValidity: 'unverified' })
    expect(route.license).toContain('ODbL')
    expect(route.sourceRef).toMatch(/^https:\/\/api.openstreetmap.org\//)
    expect(() => parseCandidate(input, productionCatalog.routes.find(entry => entry.id === (id === 'A3-1' ? 'A3-2' : 'A3-1'))!)).toThrow(RouteDataError)
  })
})

describe('loadRoute', () => {
  it.each(['provenance', 'properties'] as const)('rejects every explicit identity contradiction in %s with matching digest', async location => {
    for (const [field, value] of Object.entries({ route_id: 'B7-2', route_code: 'B7', direction: 2 })) {
      const data = candidate()
      Reflect.set(location === 'provenance' ? data.provenance : data.features[0].properties, field, value)
      await expect(loadRoute(entry('A3-1', data), { fetchImpl: async () => new Response(JSON.stringify(data)) }), field).rejects.toThrow(RouteDataError)
    }
  })

  it('loads an evidenced candidate with unknown source declarations from a mixed catalog', async () => {
    const data = candidate()
    for (const metadata of [data.provenance, data.features[0].properties]) {
      Reflect.set(metadata, 'source_timestamp', null)
      Reflect.set(metadata, 'license', null)
    }
    const selected = entry('A3-1', data)
    selected.source.timestamp = selected.source.license = null
    const catalog = JSON.parse(readFileSync('public/data/catalog/catalog.json', 'utf8'))
    catalog.routes = [selected, { ...productionCatalog.routes[0], status: 'needs_review', geometry: null, source: { ...productionCatalog.routes[0].source, timestamp: null, license: null }, reasons: ['source_timestamp_invalid', 'source_license_invalid'] }]
    const parsed = parseCatalog(catalog)
    const route = await loadRoute(parsed.routes.find(item => item.id === selected.id)!, { fetchImpl: async () => new Response(JSON.stringify(data)) })
    expect(route.sourceTimestamp).toBeNull()
    expect(route.license).toBeNull()
    expect(parsed.routes).toHaveLength(2)
  })

  it.each(['provenance', 'properties'] as const)('rejects null/known source disagreement in %s with matching digest', async location => {
    for (const field of ['source_timestamp', 'license']) {
      const data = candidate()
      Reflect.set(location === 'provenance' ? data.provenance : data.features[0].properties, field, null)
      await expect(loadRoute(entry('A3-1', data), { fetchImpl: async () => new Response(JSON.stringify(data)) })).rejects.toThrow(RouteDataError)
    }
  })
  it.each([['/piloto/', '/piloto/data/catalog/A3-1-candidate.geojson'], ['/piloto', '/piloto/data/catalog/A3-1-candidate.geojson'], ['/', '/data/catalog/A3-1-candidate.geojson']])('loads valid data under base %s', async (baseUrl, expectedUrl) => {
    let requested: unknown
    const fetchImpl: typeof fetch = async (url) => { requested = url; return new Response(JSON.stringify(candidate())) }
    const route = await loadRoute(entry(), { baseUrl, fetchImpl })
    expect(requested).toBe(expectedUrl)
    expect(route.positions[0]).toEqual([5.83, -73.04])
  })

  it('uses the Vite base by default', async () => {
    let requested: unknown
    await loadRoute(entry(), { fetchImpl: async (url) => { requested = url; return new Response(JSON.stringify(candidate())) } })
    expect(requested).toBe(`${import.meta.env.BASE_URL}data/catalog/A3-1-candidate.geojson`)
  })

  it('rejects non-successful HTTP responses', async () => {
    await expect(loadRoute(entry(), { fetchImpl: async () => new Response('missing', { status: 404 }) })).rejects.toThrow(RouteDataError)
  })

  it('identifies invalid JSON', async () => {
    const selected = entry()
    selected.geometry!.sha256 = createHash('sha256').update('not json').digest('hex')
    await expect(loadRoute(selected, { fetchImpl: async () => new Response('not json') })).rejects.toThrow(/JSON válido/)
  })

  it('propagates AbortSignal and preserves cancellation', async () => {
    const controller = new AbortController()
    const abort = new DOMException('Cancelled', 'AbortError')
    let suppliedSignal: AbortSignal | null | undefined
    const fetchImpl: typeof fetch = async (_url, init) => { suppliedSignal = init?.signal; throw abort }
    await expect(loadRoute(entry(), { signal: controller.signal, fetchImpl })).rejects.toBe(abort)
    expect(suppliedSignal).toBe(controller.signal)
  })

  it('rejects incompatible JSON from HTTP', async () => {
    await expect(loadRoute(entry(), { fetchImpl: async () => new Response('null') })).rejects.toThrow(RouteDataError)
  })
  it('rejects altered geometry bytes with a real SHA256 digest', async () => {
    await expect(loadRoute(entry(), { fetchImpl: async () => new Response(JSON.stringify(candidate()) + '\n') })).rejects.toThrow(/SHA256/)
  })
  it('rejects geometry belonging to another identity even when its byte digest matches', async () => {
    const data = candidate()
    data.provenance.source_name = data.features[0].properties.source_name = 'A3-2.geojson'
    await expect(loadRoute(entry('A3-1', data), { fetchImpl: async () => new Response(JSON.stringify(data)) })).rejects.toThrow(/otra ruta/)
  })
  it('refuses pending entries and unsafe filenames without requesting any geometry', async () => {
    const urls: string[] = []
    const fetchImpl: typeof fetch = async url => { urls.push(String(url)); return new Response('{}') }
    const pending = structuredClone(productionCatalog.routes[0])
    pending.status = 'needs_review'
    pending.geometry = null
    pending.reasons = ['missing_order_evidence']
    await expect(loadRoute(pending, { fetchImpl })).rejects.toThrow(/geometría utilizable/)
    const selected = entry()
    selected.geometry!.file = '../A3-1-candidate.geojson'
    await expect(loadRoute(selected, { fetchImpl })).rejects.toThrow(/geometría utilizable/)
    expect(urls).toEqual([])
  })
})

describe('verify-data script', () => {
  it('accepts all bundled entries and exact bytes without a backend checkout', () => {
    expect(verifyData()).toMatchObject({ entries: 52, candidates: 52, pending: 0 })
  })
  it.each(['bytes', 'catalog', 'source', 'timestamp', 'license', 'path', 'manifest'])('fails when %s no longer matches the audit', change => {
    const folder = mkdtempSync(join(tmpdir(), 'catalog-verification-'))
    try {
      cpSync('public/data/catalog', folder, { recursive: true })
      const file = join(folder, 'A3-1-candidate.geojson')
      const catalogFile = join(folder, 'catalog.json')
      const manifestFile = join(folder, 'manifest.json')
      const catalog = JSON.parse(readFileSync(catalogFile, 'utf8'))
      const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'))
      const selected = catalog.routes.find((item: { id: string }) => item.id === 'A3-1')
      if (change === 'bytes') writeFileSync(file, readFileSync(file, 'utf8') + '\n')
      if (change === 'catalog') writeFileSync(catalogFile, readFileSync(catalogFile, 'utf8') + '\n')
      if (['source', 'timestamp', 'license', 'path'].includes(change)) {
        if (change === 'source') selected.source.sha256 = SHA2
        if (change === 'timestamp') selected.source.timestamp = '2026-10-03T00:00:00Z'
        if (change === 'license') selected.source.license = 'Other license'
        if (change === 'path') selected.geometry.file = '../A3-1-candidate.geojson'
        writeFileSync(catalogFile, JSON.stringify(catalog))
        manifest.catalog_sha256 = createHash('sha256').update(readFileSync(catalogFile)).digest('hex')
      }
      if (change === 'manifest') manifest.backend.commit = '0'.repeat(40)
      writeFileSync(manifestFile, JSON.stringify(manifest))
      expect(() => verifyData(folder)).toThrow()
    } finally { rmSync(folder, { recursive: true, force: true }) }
  })
})
