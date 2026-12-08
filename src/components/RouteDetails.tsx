import type { ReactElement } from 'react'
import { sourceLabel } from '../data/catalog'
import { reasonLabel } from '../data/reasons'
import { documentsForRoute } from '../data/routeDocuments'
import type { CatalogEntry, HistoricalRoute } from '../data/types'
import styles from './RouteDetails.module.css'

export function RouteDetails({ entry, route: loadedRoute }: { entry: CatalogEntry; route: HistoricalRoute | null }): ReactElement {
  const route = loadedRoute ?? {
    id: entry.id, from: sourceLabel(entry.from), to: sourceLabel(entry.to), operator: sourceLabel(entry.operator),
    sourceTimestamp: entry.source.timestamp, sourceSha256: entry.source.sha256, license: entry.source.license, sourceRef: null,
  }
  const documents = documentsForRoute(entry.route_code)
  const extractionDate = route.sourceTimestamp ? new Intl.DateTimeFormat('es-CO', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(route.sourceTimestamp)) : 'Sin documentar'

  return (
    <section className={styles.panel} aria-labelledby="details-heading">
      <div className={styles.heading}>
        <h2 id="details-heading">Detalle del recorrido</h2>
        <span className={styles.code}>{route.id}</span>
      </div>
      <p className={styles.direction}>{route.from} → {route.to}</p>
      <dl className={styles.facts}>
        <div><dt>Inicio histórico</dt><dd>{route.from}</dd></div>
        <div><dt>Fin histórico</dt><dd>{route.to}</dd></div>
        <div><dt>Operador histórico</dt><dd>{route.operator}</dd></div>
        <div><dt>Archivo de origen</dt><dd>{entry.source.name}</dd></div>
        <div><dt>SHA256 del origen</dt><dd>{sourceLabel(route.sourceSha256)}</dd></div>
        <div><dt>Extracción del origen</dt><dd>{route.sourceTimestamp ? <time dateTime={route.sourceTimestamp}>{extractionDate}</time> : extractionDate}</dd></div>
        <div><dt>Estado actual</dt><dd>Operación sin confirmar</dd></div>
        <div><dt>Licencia de los datos</dt><dd>{sourceLabel(route.license)}{route.license && <> Datos de <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> bajo <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a>.</>}</dd></div>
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
      <p className={styles.sourceNote}>La fecha corresponde a la extracción del origen, no a una verificación del servicio.</p>
      {route.sourceRef && <a href={route.sourceRef}>Ver evidencia del recorrido {route.id}</a>}
    </section>
  )
}
