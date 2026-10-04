import { readFileSync } from 'node:fs'
import { vi } from 'vitest'
import type { RouteId } from '../data/types'

type PendingRequest = {
  url: string
  signal: AbortSignal | null | undefined
  respond: (body: unknown, status?: number) => void
  reject: (error: Error) => void
}

// Exercise the actual loader and parser while deliberately ignoring cancellation.
export function controlledHttp() {
  const requests: PendingRequest[] = []
  vi.stubGlobal('fetch', (url: string, options?: RequestInit) => new Promise<Response>((resolve, reject) => {
    requests.push({
      url, signal: options?.signal, reject,
      respond: (body, status = 200) => resolve(new Response(JSON.stringify(body), { status })),
    })
  }))
  return requests
}

export function candidate(id: RouteId): unknown {
  return JSON.parse(readFileSync(`public/data/a3/${id}-candidate.geojson`, 'utf8'))
}
