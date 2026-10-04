import { useCallback, useEffect, useState } from 'react'
import { loadRoute, RouteDataError } from '../data/loadRoute'
import type { HistoricalRoute, RouteId } from '../data/types'

export type RouteLoadState =
  | { status: 'loading'; id: RouteId }
  | { status: 'error'; id: RouteId; message: string }
  | { status: 'ready'; id: RouteId; route: HistoricalRoute }

export function useHistoricalRoute(id: RouteId): { state: RouteLoadState; retry: () => void } {
  const [request, setRequest] = useState({ id })
  const [result, setResult] = useState<{ request: { id: RouteId }; state: RouteLoadState } | null>(null)
  const retry = useCallback(() => setRequest((previous) => ({ id: previous.id })), [])

  // A new selection gets a distinct request identity before committing this render.
  // Returning A → B → A must not revive A's previous successful response.
  if (request.id !== id) setRequest({ id })

  useEffect(() => {
    const id = request.id
    const controller = new AbortController()
    let active = true
    loadRoute(id, { signal: controller.signal }).then(
      (route) => {
        if (active) setResult({ request, state: { status: 'ready', id, route } })
      },
      (error: unknown) => {
        if (!active) return
        const message = error instanceof RouteDataError
          ? error.message
          : `No se pudo cargar ${id}. Comprueba la conexión y vuelve a intentarlo.`
        setResult({ request, state: { status: 'error', id, message } })
      },
    )
    return () => {
      active = false
      controller.abort()
    }
  }, [request])

  // Hide stale results during render, before the next effect starts its request.
  const state: RouteLoadState = result?.request === request && request.id === id
    ? result.state
    : { status: 'loading', id }
  return { state, retry }
}
