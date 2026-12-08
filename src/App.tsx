import { Button, Theme } from '@radix-ui/themes'
import { useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { RouteDetails } from './components/RouteDetails'
import { RouteViewport } from './components/RouteViewport'
import { initialRoute, routeCodes, sourceLabel } from './data/catalog'
import { useHistoricalCatalog } from './hooks/useHistoricalCatalog'
import { useHistoricalRoute } from './hooks/useHistoricalRoute'
import styles from './App.module.css'
import { useThemePreference } from './hooks/useThemePreference'
import type { ThemePreference } from './hooks/useThemePreference'
import { usePlanner } from './planner/usePlanner'
import { JourneyForm } from './planner/JourneyForm'
import { JourneyResults } from './planner/JourneyResults'
import { optionJourney } from './planner/types'
import type { Endpoint } from './planner/types'

const themeOptions: { value: ThemePreference; label: string; icon: ReactElement }[] = [
  {
    value: 'system',
    label: 'Sistema',
    icon: <><rect x="3" y="4" width="18" height="13" rx="2" /><path d="M12 17v4m-4 0h8" /></>,
  },
  {
    value: 'light',
    label: 'Claro',
    icon: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5" /></>,
  },
  {
    value: 'dark',
    label: 'Oscuro',
    icon: <path d="M20.9 13.4A9 9 0 0 1 10.6 3.1a9 9 0 1 0 10.3 10.3Z" />,
  },
]

export default function App(): ReactElement {
  const [mode, setMode] = useState<'explore'|'plan'>('plan')
  const theme = useThemePreference()
  const planner = usePlanner()
  const [editingRequest, setEditingRequest] = useState<number | null>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const [picking, setPicking] = useState<Endpoint | null>(null)
  const selected = planner.state.status === 'ready' ? planner.state.result.alternatives.find(item => optionJourney(item).id === planner.state.selectedId) : undefined
  const alternative = selected ? optionJourney(selected) : null
  const summary = alternative && editingRequest !== planner.state.requestId

  function revealMap() {
    if (window.matchMedia?.('(max-width: 51.99rem)').matches) {
      viewport.current?.scrollIntoView({ block: 'start' })
    }
  }
  function stopPicking() {
    if (picking) document.getElementById(`pick-${picking}`)?.focus()
    setPicking(null)
  }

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
    <Theme className={styles.app} appearance={theme.appearance} accentColor="blue" grayColor="slate" radius="medium">
      <a className={styles.skipLink} href="#contenido">Saltar al contenido</a>
      <header className={styles.header}>
        <div className={styles.headerContent}>
          <a className={styles.brand} href="#contenido">
            <span className={styles.brandMark}>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <rect x="5" y="3.5" width="14" height="15" rx="3" />
                <path d="M5 12h14M7 21v-2.5m10 2.5v-2.5M8.5 15.3h.01m6.99 0h.01" />
              </svg>
            </span>
            Rutas Duitama
          </a>
          <nav className={styles.modes} aria-label="Modo de consulta">
            <button type="button" aria-pressed={mode === 'plan'} onClick={() => setMode('plan')}>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="6" cy="5" r="2" /><circle cx="18" cy="19" r="2" />
                <path d="M8 5h7.5a3.5 3.5 0 0 1 0 7h-7a3.5 3.5 0 0 0 0 7H16" />
              </svg>
              Planear viaje
            </button>
            <button type="button" aria-pressed={mode === 'explore'} onClick={() => {
              planner.cancel()
              setPicking(null)
              setMode('explore')
            }}>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15" />
              </svg>
              Explorar rutas
            </button>
          </nav>
          <fieldset className={styles.themeSwitch} aria-label="Tema">
            {themeOptions.map(({ value, label, icon }) => (
              <label className={styles.themeOption} key={value} title={label}>
                <input
                  type="radio"
                  name="theme"
                  value={value}
                  aria-label={label}
                  checked={theme.preference === value}
                  onChange={() => theme.choosePreference(value)}
                />
                <span className={styles.themeIcon}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    {icon}
                  </svg>
                </span>
              </label>
            ))}
          </fieldset>
        </div>
      </header>
      <main className={styles.main} id="contenido" tabIndex={-1}>
        <div className={styles.intro}>
          <div className={styles.introCopy}>
            <h1>{mode === 'explore' ? 'Catálogo histórico' : 'Planificador de viajes'}</h1>
            <p>{mode === 'explore' ? 'Consulta las rutas y sus sentidos documentados.' : 'Compara viajes directos y con un transbordo.'}</p>
          </div>
          <p className={styles.notice}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" /><path d="M12 7.5v4.7l3 1.8" />
            </svg>
            Recorrido histórico de 2016. Operación actual sin confirmar
          </p>
        </div>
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
              <Button className={styles.retry} type="button" onClick={catalogLoad.state.status === 'error' ? catalogLoad.retry : retry}>Reintentar carga</Button>
            )}
            <p className={styles.selectionNote}>Los trazados registrados son una referencia histórica. Los horarios y las condiciones actuales del servicio están sin confirmar.</p>
          </section>
          {mode === 'plan' && <div className={styles.searchPanel}>
            {summary ? (
              <section className={styles.summary} aria-label="Búsqueda actual">
                <div className={styles.summaryHeader}>
                  <h2>Tu viaje</h2>
                  <Button type="button" size="2" variant="soft" onClick={() => {
                    setEditingRequest(planner.state.requestId)
                    requestAnimationFrame(() => document.getElementById('planner-origin')?.focus())
                  }}>Editar búsqueda</Button>
                </div>
                <dl className={styles.summaryPlaces}>
                  <div><dt>Origen</dt><dd>{planner.state.origin.chosen?.label}</dd></div>
                  <div><dt>Destino</dt><dd>{planner.state.destination.chosen?.label}</dd></div>
                </dl>
                <p className={styles.summaryLimit}>Hasta {planner.state.maxWalk} m a pie por extremo</p>
              </section>
            ) : <JourneyForm planner={planner} picking={picking} onPick={endpoint => {
              if (!endpoint) {
                stopPicking()
                return
              }
              planner.cancel()
              setPicking(endpoint)
              viewport.current?.querySelector<HTMLElement>('.leaflet-container')?.focus()
            }} />}
          </div>}
          <div className={styles.viewport} ref={viewport}>
            <RouteViewport route={route} appearance={theme.appearance} plannerOverlay={mode === 'plan' ? { origin: planner.state.origin.chosen?.point ?? null, destination: planner.state.destination.chosen?.point ?? null, alternative, picking } : undefined} onPick={point => {
              if (!picking) return
              planner.choose(picking, { id: `map-${picking}`, label: 'Punto seleccionado', point })
              stopPicking()
            }} />
          </div>
          {mode === 'plan' && <div className={styles.results} id="alternativas" tabIndex={-1}>
            <JourneyResults planner={planner} onSelect={revealMap} />
          </div>}
          {mode === 'explore' && entry && (route || state.status === 'needs_review') && (
            <div className={styles.details}><RouteDetails entry={entry} route={route} /></div>
          )}
        </div>
        <aside className={styles.flexibleNote} aria-label="Parada y descenso flexible">
          <strong>Parada y descenso flexible</strong>
          <p>Las personas hacen la parada y solicitan el descenso a lo largo del recorrido. Este visor no determina puntos seguros o permitidos para hacerlo.</p>
        </aside>
      </main>
      <footer className={styles.footer}>
        <p>Datos históricos: <a href="https://www.openstreetmap.org/copyright">© colaboradores de OpenStreetMap</a>, bajo <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a>.</p>
      </footer>
    </Theme>
  )
}
