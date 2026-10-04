import type { ReactElement } from 'react'
import type { HistoricalRoute } from '../data/types'
import { RouteMap } from '../map/RouteMap'
import styles from './RouteViewport.module.css'

export function RouteViewport({ route }: { route: HistoricalRoute | null }): ReactElement {
  return (
    <section aria-label="Mapa del recorrido histórico" className={styles.viewport}>
      <RouteMap route={route} />
    </section>
  )
}
