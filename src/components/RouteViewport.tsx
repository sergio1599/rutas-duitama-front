import type { ReactElement } from 'react'
import type { HistoricalRoute } from '../data/types'
import { RouteMap } from '../map/RouteMap'
import { getBasemap } from '../map/config'
import type { MapAppearance } from '../map/config'
import type { PlannerOverlay } from '../map/PlannerLayers'
import type { Point } from '../planner/types'
import styles from './RouteViewport.module.css'

export function RouteViewport({ route, plannerOverlay, onPick, appearance = 'light' }: { route: HistoricalRoute | null; appearance?: MapAppearance; plannerOverlay?: PlannerOverlay; onPick?: (point: Point) => void }): ReactElement {
  const basemap = getBasemap(appearance)
  return (
    <section aria-label={plannerOverlay ? 'Mapa del viaje directo' : 'Mapa del recorrido histórico'} className={styles.viewport} data-basemap={basemap.carto ? 'carto' : undefined}>
      <RouteMap basemap={basemap} appearance={appearance} route={route} plannerOverlay={plannerOverlay} onPick={onPick} />
    </section>
  )
}
