import { useState } from 'react'
import type { ReactElement } from 'react'
import { RouteDetails } from './components/RouteDetails'
import { RouteViewport } from './components/RouteViewport'
import { ROUTES } from './data/routes'
import type { RouteId } from './data/types'
import { useHistoricalRoute } from './hooks/useHistoricalRoute'
import styles from './App.module.css'

export default function App(): ReactElement {
  const [id, setId] = useState<RouteId>('A3-1')
  const { state, retry } = useHistoricalRoute(id)
  const route = state.status === 'ready' ? state.route : null
  const statusMessage = state.status === 'loading'
    ? `Cargando recorrido ${id}…`
    : state.status === 'error'
      ? state.message
      : `Recorrido ${id} disponible: ${state.route.from} → ${state.route.to}.`

  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <a className={styles.brand} href="#contenido">Rutas Duitama</a>
        <span className={styles.context}>Archivo de recorridos urbanos</span>
      </header>
      <main id="contenido">
        <div className={styles.intro}>
          <p className={styles.eyebrow}>Duitama · Boyacá</p>
          <h1>Explorador A3</h1>
          <p className={styles.subtitle}>Consulta los dos sentidos documentados del recorrido.</p>
        </div>
        <p className={styles.notice}>Recorrido histórico de 2016. Operación actual sin confirmar</p>
        <div className={styles.layout}>
          <section className={styles.selection} aria-labelledby="selection-heading">
            <h2 id="selection-heading">Elige un sentido</h2>
            <p className={styles.selectionHint}>Ruta A3 · Operador histórico Tundama</p>
            <label htmlFor="route-direction">Sentido del recorrido</label>
            <select id="route-direction" value={id} onChange={(event) => setId(event.target.value as RouteId)}>
              {(Object.keys(ROUTES) as RouteId[]).map((routeId) => (
                <option key={routeId} value={routeId}>
                  {routeId} · {ROUTES[routeId].from} → {ROUTES[routeId].to}
                </option>
              ))}
            </select>
            <p className={styles.loadStatus} role="status" aria-live="polite" aria-atomic="true">{statusMessage}</p>
            {state.status === 'error' && (
              <button className={styles.retry} type="button" onClick={retry}>Reintentar carga</button>
            )}
            <div className={styles.selectionNote}>
              <h3>Una referencia histórica</h3>
              <p>Estos datos permiten explorar el trazado registrado. No confirman el servicio, horarios ni condiciones actuales.</p>
            </div>
          </section>
          <div className={styles.viewport}>
            <RouteViewport route={route} />
          </div>
          {route && <div className={styles.details}><RouteDetails route={route} /></div>}
        </div>
        <aside className={styles.flexibleNote} aria-label="Parada y descenso flexible">
          <strong>Parada y descenso flexible</strong>
          <p>Las personas hacen la parada y solicitan el descenso a lo largo del recorrido. Este visor no determina puntos seguros o permitidos para hacerlo.</p>
        </aside>
      </main>
      <footer className={styles.footer}>
        <p>Datos históricos: <a href="https://www.openstreetmap.org/copyright">© colaboradores de OpenStreetMap</a>, bajo <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a>.</p>
      </footer>
    </div>
  )
}
