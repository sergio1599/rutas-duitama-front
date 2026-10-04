import type { ReactElement } from 'react'
import type { HistoricalRoute } from '../data/types'

export function RouteViewport({ route }: { route: HistoricalRoute | null }): ReactElement {
  return (
    <section aria-label="Mapa del recorrido histórico" style={{ display: 'grid', placeContent: 'center', minHeight: '22rem', padding: '2rem', textAlign: 'center' }}>
      <h2>Recorrido histórico</h2>
      <p>{route ? `${route.id} · ${route.from} → ${route.to}` : 'Sin recorrido para mostrar.'}</p>
      <p>La vista del mapa se incorporará en la siguiente etapa.</p>
    </section>
  )
}
