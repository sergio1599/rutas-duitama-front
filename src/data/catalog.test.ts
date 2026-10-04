import { readFileSync } from 'node:fs'
import { webcrypto } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { initialRoute, loadCatalog, parseCatalog, parseManifest, routeCodes, sourceLabel } from './catalog'

const input = () => JSON.parse(readFileSync('public/data/catalog/catalog.json', 'utf8'))
afterEach(() => vi.unstubAllGlobals())

describe('historical catalog contract', () => {
  it('accepts nullable candidate declarations without hiding a sanitized pending entry', () => {
    const data = input()
    const entry = data.routes.find((item: { id: string }) => item.id === 'A3-1')
    entry.source.timestamp = entry.source.license = null
    data.routes[0].source.timestamp = data.routes[0].source.license = null
    data.routes[0].reasons = ['source_timestamp_invalid', 'source_license_invalid']
    const catalog = parseCatalog(data)
    expect(catalog.routes).toHaveLength(52)
    expect(sourceLabel(catalog.routes.find(item => item.id === 'A3-1')!.source.license)).toBe('Sin documentar')
  })
  it('keeps all 52 directions and orders route codes naturally', () => {
    const catalog = parseCatalog(input())
    expect(catalog.routes).toHaveLength(52)
    expect(catalog.routes.filter(entry => entry.status === 'candidate')).toHaveLength(2)
    expect(routeCodes(catalog).slice(0, 11)).toEqual(['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'A10', 'A11'])
    expect(initialRoute(catalog)?.id).toBe('A3-1')
  })
  it('supports empty catalogs, fallback selection, and undocumented names', () => {
    const data = input()
    data.routes = [data.routes[1], data.routes[0]]
    data.routes[0].from = data.routes[0].to = data.routes[0].operator = null
    expect(initialRoute(parseCatalog(data))?.id).toBe('A1-1')
    expect(sourceLabel(parseCatalog(data).routes[1].from)).toBe('Sin documentar')
    data.routes = []
    expect(initialRoute(parseCatalog(data))).toBeNull()
  })
  it.each(['version', 'source', 'duplicate', 'identity', 'status', 'validity', 'hash', 'path', 'pending-geometry', 'candidate-geometry', 'date', 'reasons', 'null-candidate-hash', 'null-readable-hash'])('rejects incompatible %s', scenario => {
    const data = input()
    const entry = data.routes.find((item: { id: string }) => item.id === 'A3-1')
    if (scenario === 'version') data.schema_version = 2
    if (scenario === 'source') data.source.commit = 'main'
    if (scenario === 'duplicate') data.routes.push(data.routes[0])
    if (scenario === 'identity') entry.route_code = 'A9'
    if (scenario === 'status') entry.status = 'operating'
    if (scenario === 'validity') entry.operational_validity = 'verified'
    if (scenario === 'hash') entry.geometry.sha256 = 'abc'
    if (scenario === 'path') entry.geometry.file = '../A3-1-candidate.geojson'
    if (scenario === 'pending-geometry') data.routes[0].geometry = entry.geometry
    if (scenario === 'candidate-geometry') entry.geometry = null
    if (scenario === 'date') entry.source.timestamp = '2016-02-30T00:00:00Z'
    if (scenario === 'reasons') entry.reasons = [3]
    if (scenario === 'null-candidate-hash') entry.source.sha256 = null
    if (scenario === 'null-readable-hash') data.routes[0].source.sha256 = null
    expect(() => parseCatalog(data)).toThrow()
  })
  it('allows an unreadable pending source with a null hash and unknown reason codes', () => {
    const data = input()
    data.routes[0].source.sha256 = null
    data.routes[0].source.timestamp = null
    data.routes[0].source.license = null
    data.routes[0].reasons = ['source_unreadable', 'future_reason']
    expect(parseCatalog(data).routes[0].source.sha256).toBeNull()
  })
  it.each<{ name: string; status: unknown }>([
    { name: 'array', status: ['needs_review'] },
    { name: 'coercible object', status: { toString: (): string => 'needs_review' } },
    { name: 'object', status: { value: 'needs_review' } },
    { name: 'null', status: null },
    { name: 'boolean', status: true },
  ])('rejects $name status instead of coercing it into a usable entry', ({ status }) => {
    const data = input()
    data.routes[0].status = status
    expect(() => parseCatalog(data)).toThrow(/metadatos o estado incompatibles/)
  })
  it.each([null, {}, { schema_version: 1, backend: { repository: 'x', commit: 'main' }, catalog_sha256: 'abc' }])('rejects invalid manifest %j', manifest => {
    expect(() => parseManifest(manifest)).toThrow()
  })
  it('loads local manifest then catalog under the Vite base and verifies exact bytes', async () => {
    vi.stubGlobal('crypto', webcrypto)
    const urls: string[] = []
    const fetchImpl: typeof fetch = async url => {
      urls.push(String(url))
      return new Response(readFileSync(`public/data/catalog/${String(url).split('/').at(-1)}`, 'utf8'))
    }
    expect((await loadCatalog({ baseUrl: '/piloto', fetchImpl })).routes).toHaveLength(52)
    expect(urls).toEqual(['/piloto/data/catalog/manifest.json', '/piloto/data/catalog/catalog.json'])
  })
  it('rejects altered catalog bytes before returning any entry', async () => {
    vi.stubGlobal('crypto', webcrypto)
    const fetchImpl: typeof fetch = async url => new Response(readFileSync(`public/data/catalog/${String(url).split('/').at(-1)}`, 'utf8') + (String(url).endsWith('catalog.json') ? '\n' : ''))
    await expect(loadCatalog({ fetchImpl })).rejects.toThrow(/SHA256/)
  })
  it.each([404, 503])('reports missing catalog HTTP %s', async status => {
    await expect(loadCatalog({ fetchImpl: async () => new Response('', { status }) })).rejects.toThrow(String(status))
  })
})
