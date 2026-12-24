import type { ReactElement } from 'react'
import { sourceLabel } from '../data/catalog'
import { reasonLabel } from '../data/reasons'
import { documentsForRoute } from '../data/routeDocuments'
import { operatorFamily, operatorName } from '../data/routeOperators'
import type { CatalogEntry, HistoricalRoute } from '../data/types'
import styles from './RouteDetails.module.css'
import { formatMonth, localeOf, useI18n } from '../i18n'

export function RouteDetails({ entry, route: loadedRoute }: { entry: CatalogEntry; route: HistoricalRoute | null }): ReactElement {
  const { t, lang } = useI18n()
  const from = loadedRoute?.from ?? sourceLabel(entry.from)
  const to = loadedRoute?.to ?? sourceLabel(entry.to)
  const sourceTimestamp = loadedRoute ? loadedRoute.sourceTimestamp : entry.source.timestamp
  const documents = documentsForRoute(entry.route_code)
  const extractionDate = sourceTimestamp ? new Intl.DateTimeFormat(localeOf(lang), {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(sourceTimestamp)) : t.catalog.undocumented

  return (
    <section className={styles.panel} aria-labelledby="details-heading">
      <div className={styles.heading}>
        <h2 id="details-heading">{t.app.routeDetails}</h2>
        <span className={styles.code} data-operator-family={operatorFamily(entry)}>{entry.id}</span>
      </div>
      <p className={styles.operator}>{operatorName(entry)}</p>
      <p className={styles.direction}>{from} → {to}</p>
      <p className={styles.serviceInformation}>{t.details.serviceInformation}</p>
      <dl className={styles.facts}>
        <dt>{t.details.recordDate}</dt>
        <dd>{sourceTimestamp ? <time dateTime={sourceTimestamp}>{extractionDate}</time> : extractionDate}</dd>
      </dl>
      {entry.status === 'needs_review' && <div><h3>{t.details.needsReviewTitle}</h3><p>{t.details.needsReviewBody}</p><ul>{entry.reasons.map((reason, index) => <li key={`${reason}-${index}`}>{reasonLabel(reason)}</li>)}</ul></div>}
      {documents.length > 0 && (
        <section className={styles.documents} aria-labelledby="route-documents-heading">
          <h3 id="route-documents-heading">{t.details.documents}</h3>
          <ul>
            {documents.map(({ date, summary, title, href }) => (
              <li key={href}>
                <p><time dateTime={date}>{formatMonth(date, lang)}</time>. {t.documents[summary]}</p>
                <a href={href}>{title}</a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  )
}
