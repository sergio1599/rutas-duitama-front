import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { parseCatalog } from '../data/catalog'
import type { CatalogEntry } from '../data/types'

export function catalogFixture() {
  const catalog = JSON.parse(readFileSync('public/data/catalog/catalog.json', 'utf8'))
  // Explicit mixed-state fixture preserves pending regressions as shipped data evolves.
  for (const entry of catalog.routes) {
    if (entry.route_code === 'A3') continue
    entry.status = 'needs_review'
    entry.geometry = null
    entry.reasons = ['missing_order_evidence']
  }
  return catalog
}
export function catalogEntry(id: string): CatalogEntry {
  return parseCatalog(catalogFixture()).routes.find(entry => entry.id === id)!
}
// Synthetic catalog evidence for exercising dynamic identities, never shipped data.
export function dynamicFixture() {
  const catalog = catalogFixture()
  const entry = structuredClone(catalog.routes.find((item: CatalogEntry) => item.id === 'A3-1'))
  const data = JSON.parse(readFileSync('public/data/catalog/A3-1-candidate.geojson', 'utf8'))
  entry.id = 'A12-1'
  entry.route_code = 'A12'
  entry.from = entry.to = entry.operator = null
  entry.source.name = 'A12-1.geojson'
  data.provenance.source_name = data.features[0].properties.source_name = entry.source.name
  for (const metadata of [data.provenance, data.features[0].properties]) {
    metadata.route_id = entry.id
    metadata.route_code = entry.route_code
    metadata.direction = entry.direction
  }
  const bytes = JSON.stringify(data)
  entry.geometry = { file: 'A12-1-candidate.geojson', sha256: createHash('sha256').update(bytes).digest('hex') }
  catalog.routes = catalog.routes.filter((item: CatalogEntry) => item.id !== entry.id)
  catalog.routes.push(entry)
  return { catalog, bytes }
}
