import type { ReactElement } from 'react'
import { sourceLabel } from '../data/catalog'
import { reasonLabel } from '../data/reasons'
import { documentsForRoute } from '../data/routeDocuments'
import { operatorFamily, operatorName } from '../data/routeOperators'
import type { CatalogEntry, HistoricalRoute } from '../data/types'
import styles from './RouteDetails.module.css'

export function RouteDetails({ entry, route: loadedRoute }: { entry: CatalogEntry; route: HistoricalRoute | null }): ReactElement {
  const from = loadedRoute?.from ?? sourceLabel(entry.from)
  const to = loadedRoute?.to ?? sourceLabel(entry.to)
  const sourceTimestamp = loadedRoute ? loadedRoute.sourceTimestamp : entry.source.timestamp
  const documents = documentsForRoute(entry.route_code)
  const extractionDate = sourceTimestamp ? new Intl.DateTimeFormat('es-CO', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(sourceTimestamp)) : 'Sin documentar'

  return (
    <section className={styles.panel} aria-labelledby="details-heading">
      <div className={styles.heading}>
        <h2 id="details-heading">Detalle del recorrido</h2>
        <span className={styles.code} data-operator-family={operatorFamily(entry)}>{entry.id}</span>
      </div>
      <p className={styles.operator}>{operatorName(entry)}</p>
      <p className={styles.direction}>{from} → {to}</p>
      <dl className={styles.facts}>
        <dt>Fecha del registro histórico</dt>
        <dd>{sourceTimestamp ? <time dateTime={sourceTimestamp}>{extractionDate}</time> : extractionDate}</dd>
      </dl>
      {entry.status === 'needs_review' && <div><h3>Pendiente de revisión</h3><p>Este sentido está documentado, pero no dispone de un recorrido reconstruido con evidencia suficiente.</p><ul>{entry.reasons.map((reason, index) => <li key={`${reason}-${index}`}>{reasonLabel(reason)}</li>)}</ul></div>}
      {documents.length > 0 && (
        <section className={styles.documents} aria-labelledby="route-documents-heading">
          <h3 id="route-documents-heading">Información documentada</h3>
          <ul>
            {documents.map(({ date, dateLabel, summary, title, href }) => (
              <li key={href}>
                <p><time dateTime={date}>{dateLabel}</time>. {summary}</p>
                <a href={href}>{title}</a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {loadedRoute?.sourceRef && <a href={loadedRoute.sourceRef}>Ver evidencia del recorrido {entry.id}</a>}
    </section>
  )
}
