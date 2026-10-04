import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { parseCatalog, parseManifest } from '../src/data/catalog.ts'
import { parseCandidate } from '../src/data/loadRoute.ts'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')

// Callable directly so tests exercise real temporary files without starting children.
export function verifyData(folder = resolve('public/data/catalog')) {
  const directory = folder instanceof URL ? fileURLToPath(folder) : folder
  const manifest = parseManifest(JSON.parse(readFileSync(resolve(directory, 'manifest.json'), 'utf8')))
  const bytes = readFileSync(resolve(directory, 'catalog.json'))
  if (hash(bytes) !== manifest.catalog_sha256) throw new Error('Catálogo: SHA256 no coincide')
  const catalog = parseCatalog(JSON.parse(bytes.toString('utf8')))
  let candidates = 0
  for (const entry of catalog.routes) {
    if (entry.status !== 'candidate') continue
    const geometry = readFileSync(resolve(directory, entry.geometry.file))
    if (hash(geometry) !== entry.geometry.sha256) throw new Error(`${entry.id}: SHA256 derivado no coincide`)
    parseCandidate(JSON.parse(geometry.toString('utf8')), entry)
    candidates += 1
  }
  return { entries: catalog.routes.length, candidates, pending: catalog.routes.length - candidates }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const counts = verifyData(new URL('../public/data/catalog/', import.meta.url))
    console.log(`Catálogo: ${counts.entries} sentidos; ${counts.candidates} candidatos; ${counts.pending} pendientes. SHA256, identidad y procedencia conservados.`)
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  }
}
