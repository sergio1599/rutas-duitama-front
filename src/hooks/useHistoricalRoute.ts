import { useCallback, useEffect, useState } from 'react'
import { loadRoute, RouteDataError } from '../data/loadRoute'
import { messages } from '../i18n'
import type { CatalogEntry, HistoricalRoute, RouteId } from '../data/types'

export type RouteLoadState =
  | { status: 'idle' }
  | { status: 'needs_review'; id: RouteId; entry: CatalogEntry }
  | { status: 'loading'; id: RouteId }
  | { status: 'error'; id: RouteId; message: string }
  | { status: 'ready'; id: RouteId; route: HistoricalRoute }

export function useHistoricalRoute(entry: CatalogEntry | null): { state: RouteLoadState; retry: () => void } {
  const [request, setRequest] = useState({ entry })
  const [result, setResult] = useState<{ request: { entry: CatalogEntry | null }; state: RouteLoadState } | null>(null)
  const retry = useCallback(() => setRequest((previous) => ({ entry: previous.entry })), [])

  // A new selection gets a distinct request identity before committing this render.
  // Returning A → B → A must not revive A's previous successful response.
  if (request.entry !== entry) setRequest({ entry })

  useEffect(() => {
    const entry = request.entry
    if (!entry || entry.status === 'needs_review') return
    const id = entry.id
    const controller = new AbortController()
    let active = true
    loadRoute(entry, { signal: controller.signal }).then(
      (route) => {
        if (active) setResult({ request, state: { status: 'ready', id, route } })
      },
      (error: unknown) => {
        if (!active) return
        const message = error instanceof RouteDataError
          ? error.message
          : messages().catalog.routeLoadFailed(id)
        setResult({ request, state: { status: 'error', id, message } })
      },
    )
    return () => {
      active = false
      controller.abort()
    }
  }, [request])

  // Hide stale results during render, before the next effect starts its request.
  const state: RouteLoadState = !entry ? { status: 'idle' }
    : entry.status === 'needs_review' ? { status: 'needs_review', id: entry.id, entry }
    : result?.request === request && request.entry === entry ? result.state
    : { status: 'loading', id: entry.id }
  return { state, retry }
}
