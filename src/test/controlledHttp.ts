import { readFileSync } from 'node:fs'
import { createHash, webcrypto } from 'node:crypto'
import { vi } from 'vitest'
import type { RouteId } from '../data/types'

type PendingRequest = {
  url: string
  signal: AbortSignal | null | undefined
  respond: (body: unknown, status?: number) => void
  reject: (error: Error) => void
}

// Exercise the actual loader and parser while deliberately ignoring cancellation.
export { catalogFixture, catalogEntry, dynamicFixture } from './catalogFixtures'

export function controlledHttp(options: { catalog?: unknown; autoCatalog?: boolean } = {}) {
  const requests: PendingRequest[] = []
  vi.stubGlobal('crypto', webcrypto)
  const catalogBytes = options.catalog === undefined ? readFileSync('public/data/catalog/catalog.json', 'utf8') : JSON.stringify(options.catalog)
  const manifest = JSON.parse(readFileSync('public/data/catalog/manifest.json', 'utf8'))
  manifest.catalog_sha256 = createHash('sha256').update(catalogBytes).digest('hex')
  const autoCatalog = options.autoCatalog !== false
  vi.stubGlobal('fetch', (url: string, options?: RequestInit) => new Promise<Response>((resolve, reject) => {
    if (autoCatalog && url.endsWith('/manifest.json')) { resolve(new Response(JSON.stringify(manifest))); return }
    if (autoCatalog && url.endsWith('/catalog.json')) { resolve(new Response(catalogBytes)); return }
    requests.push({
      url, signal: options?.signal, reject,
      respond: (body, status = 200) => resolve(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })),
    })
  }))
  return requests
}

export function candidate(id: RouteId): unknown {
  return readFileSync(`public/data/catalog/${id}-candidate.geojson`, 'utf8')
}
