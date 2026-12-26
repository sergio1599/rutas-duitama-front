import type { ReactElement } from 'react'
import type { HistoricalRoute } from '../data/types'
import { RouteMap } from '../map/RouteMap'
import { getBasemap } from '../map/config'
import type { MapAppearance } from '../map/config'
import type { PlannerOverlay } from '../map/PlannerLayers'
import type { Endpoint, Point } from '../planner/types'
import type { Follow } from '../map/LocationControls'
import type { LiveLocation } from '../location/useLiveLocation'
import styles from './RouteViewport.module.css'
import { useI18n } from '../i18n'
import { googlePlacesEnabled } from '../planner/googlePlaces'

export function RouteViewport({ route, plannerOverlay, onPick, onAssign, appearance = 'light', location, follow, online = true }: { route: HistoricalRoute | null; appearance?: MapAppearance; plannerOverlay?: PlannerOverlay; onPick?: (point: Point) => void; onAssign?: (endpoint: Endpoint, point: Point) => void; location?: LiveLocation; follow?: Follow | null; online?: boolean }): ReactElement {
  const basemap = getBasemap(appearance)
  const { t } = useI18n()
  return (
    <section aria-label={plannerOverlay ? t.map.plannerLabel : t.map.routeLabel} className={styles.viewport} data-basemap={googlePlacesEnabled && (online || plannerOverlay) ? 'google' : basemap.carto ? 'carto' : undefined}>
      <RouteMap online={online} basemap={basemap} appearance={appearance} route={route} plannerOverlay={plannerOverlay} onPick={onPick} onAssign={onAssign} location={location} follow={follow} />
    </section>
  )
}
