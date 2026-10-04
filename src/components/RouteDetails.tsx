import type { ReactElement } from 'react'
import { sourceLabel } from '../data/catalog'
import { reasonLabel } from '../data/reasons'
import type { CatalogEntry, HistoricalRoute } from '../data/types'
import styles from './RouteDetails.module.css'

export function RouteDetails(props: { route: HistoricalRoute; entry?: never } | { entry: CatalogEntry; route?: never }): ReactElement {
  const entry = props.entry
  const route = props.route ?? {
    id: entry!.id, from: sourceLabel(entry!.from), to: sourceLabel(entry!.to), operator: sourceLabel(entry!.operator),
    sourceTimestamp: entry!.source.timestamp, sourceSha256: entry!.source.sha256, license: entry!.source.license, sourceRef: null,
  }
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
        <div><dt>Archivo de origen</dt><dd>{entry?.source.name ?? `${route.id}.geojson`}</dd></div>
        <div><dt>SHA256 del origen</dt><dd>{sourceLabel(route.sourceSha256)}</dd></div>
        <div><dt>Extracción del origen</dt><dd>{route.sourceTimestamp ? <time dateTime={route.sourceTimestamp}>{extractionDate}</time> : extractionDate}</dd></div>
        <div><dt>Estado actual</dt><dd>Operación sin confirmar</dd></div>
        <div><dt>Licencia de los datos</dt><dd>{sourceLabel(route.license)}{route.license && <> Datos de <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> bajo <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a>.</>}</dd></div>
      </dl>
      {entry && <div><h3>Pendiente de revisión</h3><p>Este sentido está documentado, pero no dispone de un recorrido reconstruido con evidencia suficiente.</p><ul>{entry.reasons.map((reason, index) => <li key={`${reason}-${index}`}>{reasonLabel(reason)}</li>)}</ul></div>}
      <p className={styles.sourceNote}>La fecha corresponde a la extracción del origen, no a una verificación del servicio.</p>
      {route.sourceRef && <a href={route.sourceRef}>Ver evidencia del recorrido {route.id}</a>}
    </section>
  )
}
