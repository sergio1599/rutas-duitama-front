import type { ReactElement } from 'react'
import type { HistoricalRoute } from '../data/types'
import styles from './RouteDetails.module.css'

export function RouteDetails({ route }: { route: HistoricalRoute }): ReactElement {
  const extractionDate = new Intl.DateTimeFormat('es-CO', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(route.sourceTimestamp))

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
        <div><dt>Extracción del origen</dt><dd><time dateTime={route.sourceTimestamp}>{extractionDate}</time></dd></div>
        <div><dt>Estado actual</dt><dd>Operación sin confirmar</dd></div>
        <div><dt>Licencia de los datos</dt><dd>Datos de <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> bajo <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a>.</dd></div>
      </dl>
      <p className={styles.sourceNote}>La fecha corresponde a la extracción del origen, no a una verificación del servicio.</p>
      <a href={route.sourceRef}>Ver evidencia del recorrido {route.id}</a>
    </section>
  )
}
