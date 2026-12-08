import { useState } from 'react'
import type { ReactElement } from 'react'
import { RouteDetails } from './components/RouteDetails'
import { RouteViewport } from './components/RouteViewport'
import { initialRoute, routeCodes, sourceLabel } from './data/catalog'
import { useHistoricalCatalog } from './hooks/useHistoricalCatalog'
import { useHistoricalRoute } from './hooks/useHistoricalRoute'
import styles from './App.module.css'
import { usePlanner } from './planner/usePlanner'
import { JourneyForm } from './planner/JourneyForm'
import { JourneyResults } from './planner/JourneyResults'
import { optionJourney } from './planner/types'
import type { Endpoint } from './planner/types'

export default function App(): ReactElement {
  const [mode, setMode] = useState<'explore'|'plan'>('explore')
  const planner = usePlanner()
  const [picking, setPicking] = useState<Endpoint | null>(null)
  const selected = planner.state.status === 'ready' ? planner.state.result.alternatives.find(item => optionJourney(item).id === planner.state.selectedId) : undefined
  const alternative = selected ? optionJourney(selected) : null
  const catalogLoad = useHistoricalCatalog()
  const catalog = catalogLoad.state.status === 'ready' ? catalogLoad.state.catalog : null
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const entry = catalog ? catalog.routes.find(item => item.id === selectedId) ?? initialRoute(catalog) : null
  const { state, retry } = useHistoricalRoute(entry)
  const route = state.status === 'ready' ? state.route : null
  const statusMessage = catalogLoad.state.status === 'loading' ? 'Cargando catálogo histórico…'
    : catalogLoad.state.status === 'error' ? catalogLoad.state.message
    : !entry ? 'No hay sentidos documentados en este catálogo.'
    : state.status === 'loading' ? `Cargando recorrido ${entry.id}…`
    : state.status === 'error' ? state.message
    : state.status === 'needs_review' ? `${entry.id}: Pendiente de revisión. No hay un trazado utilizable.`
    : state.status === 'ready' ? `Recorrido ${entry.id} disponible: ${state.route.from} → ${state.route.to}.` : ''

  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <a className={styles.brand} href="#contenido">Rutas Duitama</a>
        <span className={styles.context}>Archivo de recorridos urbanos</span>
      </header>
      <main id="contenido">
        <nav aria-label="Modo de consulta">
          <button type="button" aria-pressed={mode==='plan'} onClick={()=>setMode('plan')}>Planear viaje</button>
          <button type="button" aria-pressed={mode==='explore'} onClick={()=>{planner.cancel();setPicking(null);setMode('explore')}}>Explorar rutas</button>
        </nav>
        <div className={styles.intro}>
          <p className={styles.eyebrow}>Duitama · Boyacá</p>
          <h1>{mode === 'explore' ? 'Catálogo histórico' : 'Planificador de viajes'}</h1>
          <p className={styles.subtitle}>{mode === 'explore' ? 'Consulta las rutas y sus sentidos documentados.' : 'Compara viajes directos y con un transbordo.'}</p>
        </div>
        <p className={styles.notice}>Recorrido histórico de 2016. Operación actual sin confirmar</p>
        <div className={styles.layout}>
          <section className={styles.selection} aria-labelledby="selection-heading" hidden={mode!=='explore'}>
            <h2 id="selection-heading">Elige un recorrido</h2>
            {catalog && entry && <div className={styles.controls}>
              <div>
                <label htmlFor="route-code">Ruta histórica</label>
                <select id="route-code" value={entry.route_code} onChange={event => {
                  const first = catalog.routes.find(item => item.route_code === event.target.value)
                  if (first) setSelectedId(first.id)
                }}>
                  {routeCodes(catalog).map(code => <option key={code} value={code}>{code}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="route-direction">Sentido del recorrido</label>
                <select id="route-direction" value={entry.id} onChange={event => {
                  if (catalog.routes.some(item => item.id === event.target.value && item.route_code === entry.route_code)) setSelectedId(event.target.value)
                }}>
                  {catalog.routes.filter(item => item.route_code === entry.route_code).map(item => (
                    <option key={item.id} value={item.id}>{item.id} · {sourceLabel(item.from)} → {sourceLabel(item.to)}</option>
                  ))}
                </select>
              </div>
            </div>}
            <p className={styles.loadStatus} role="status" aria-live="polite" aria-atomic="true">{statusMessage}</p>
            {(catalogLoad.state.status === 'error' || state.status === 'error') && (
              <button className={styles.retry} type="button" onClick={catalogLoad.state.status === 'error' ? catalogLoad.retry : retry}>Reintentar carga</button>
            )}
            <div className={styles.selectionNote}>
              <h3>Una referencia histórica</h3>
              <p>Estos datos permiten explorar el trazado registrado. No confirman el servicio, horarios ni condiciones actuales.</p>
            </div>
          </section>
          {mode==='plan' && <div className={styles.selection}>
            <JourneyForm planner={planner} />
            <div className={styles.mapChoices} aria-label="Elegir puntos en el mapa">
              {(['origin', 'destination'] as const).map(endpoint => <button key={endpoint} type="button" aria-pressed={picking === endpoint} onClick={() => { planner.cancel(); setPicking(endpoint) }}>Elegir {endpoint === 'origin' ? 'origen' : 'destino'} en el mapa</button>)}
              {picking && <button type="button" onClick={() => setPicking(null)}>Cancelar selección en mapa</button>}
            </div>
            <JourneyResults planner={planner} />
          </div>}
          <div className={styles.viewport}>
            <RouteViewport route={route} plannerOverlay={mode === 'plan' ? { origin: planner.state.origin.chosen?.point ?? null, destination: planner.state.destination.chosen?.point ?? null, alternative, picking } : undefined} onPick={point => {
              if (!picking) return
              planner.choose(picking, { id: `map-${picking}`, label: 'Punto seleccionado', point })
              setPicking(null)
            }} />
          </div>
          {mode === 'explore' && (route ? <div className={styles.details}><RouteDetails route={route} /></div> : state.status === 'needs_review' ? <div className={styles.details}><RouteDetails entry={state.entry} /></div> : null)}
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
