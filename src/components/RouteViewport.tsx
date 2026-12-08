import type { ReactElement } from 'react'
import type { HistoricalRoute } from '../data/types'
import { RouteMap } from '../map/RouteMap'
import type { PlannerOverlay } from '../map/PlannerLayers'
import type { Point } from '../planner/types'
import styles from './RouteViewport.module.css'

export function RouteViewport({ route, plannerOverlay, onPick }: { route: HistoricalRoute | null; plannerOverlay?: PlannerOverlay; onPick?: (point: Point) => void }): ReactElement {
  return (
    <section aria-label={plannerOverlay ? 'Mapa del viaje directo' : 'Mapa del recorrido histórico'} className={styles.viewport}>
      <RouteMap route={route} plannerOverlay={plannerOverlay} onPick={onPick} />
    </section>
  )
}
