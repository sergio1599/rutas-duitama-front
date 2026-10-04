import { useCallback, useEffect, useState } from 'react'
import { loadCatalog, RouteDataError } from '../data/catalog'
import type { HistoricalCatalog } from '../data/types'

type CatalogLoadState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; catalog: HistoricalCatalog }
export function useHistoricalCatalog(): { state: CatalogLoadState; retry: () => void } {
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ attempt: number; state: CatalogLoadState } | null>(null)
  const retry = useCallback(() => setAttempt(value => value + 1), [])
  useEffect(() => {
    const controller = new AbortController()
    let active = true
    loadCatalog({ signal: controller.signal }).then(
      catalog => { if (active) setResult({ attempt, state: { status: 'ready', catalog } }) },
      (error: unknown) => {
        if (active) setResult({ attempt, state: { status: 'error', message: error instanceof RouteDataError ? error.message : 'No se pudo cargar el catálogo. Comprueba la conexión y vuelve a intentarlo.' } })
      },
    )
    return () => { active = false; controller.abort() }
  }, [attempt])
  return { state: result?.attempt === attempt ? result.state : { status: 'loading' }, retry }
}
