import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const folder = new URL('../public/data/a3/', import.meta.url)
const expectedSources = {
  'A3-1': '966c1b5d32a0963cd01659c3d645aa0d24c5286425411985e0af7fd67c38893b',
  'A3-2': '682224785c8e89c419a29c4dcc47b4e39fd1aece1c324e8c098c09134f605250',
}

try {
  const manifest = JSON.parse(readFileSync(new URL('manifest.json', folder), 'utf8'))
  if (manifest.schema_version !== 1 || manifest.backend?.commit !== '0e7effadb8d4ee751e5dec7ab3e0c7c0e5c1e90e' ||
      manifest.backend?.repository !== 'https://github.com/sergio1599/rutas-duitama-back') {
    throw new Error('Manifiesto: versión o commit de origen incompatible')
  }
  for (const [id, sourceHash] of Object.entries(expectedSources)) {
    const entry = manifest.routes?.[id]
    if (entry?.file !== `${id}-candidate.geojson` || entry.source_sha256 !== sourceHash) {
      throw new Error(`${id}: archivo o SHA256 original incompatible`)
    }
    const bytes = readFileSync(new URL(entry.file, folder))
    const derivedHash = createHash('sha256').update(bytes).digest('hex')
    if (derivedHash !== entry.derived_sha256) throw new Error(`${id}: SHA256 derivado no coincide`)
    const data = JSON.parse(bytes.toString('utf8'))
    if (data.type !== 'FeatureCollection' || data.features?.length !== 1) throw new Error(`${id}: colección incompatible`)
    for (const metadata of [data.provenance, data.features[0].properties]) {
      if (metadata?.source_name !== `${id}.geojson` || metadata.source_sha256 !== sourceHash ||
          metadata.source_timestamp !== entry.source_timestamp || metadata.license !== entry.license ||
          metadata.evidence?.source_sha256 !== sourceHash || metadata.status !== 'candidate' ||
          metadata.historical_candidate !== true || metadata.operational_validity !== 'unverified') {
        throw new Error(`${id}: metadatos originales no coinciden con el manifiesto`)
      }
    }
    console.log(`${id}: SHA256 ${derivedHash}; origen y atribución conservados`)
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
