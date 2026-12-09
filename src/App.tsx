import { Button, Theme } from '@radix-ui/themes'
import { useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { RouteAutocomplete } from './components/RouteAutocomplete'
import { RouteDetails } from './components/RouteDetails'
import { RouteViewport } from './components/RouteViewport'
import { initialRoute, routeCodes, sourceLabel } from './data/catalog'
import { useHistoricalCatalog } from './hooks/useHistoricalCatalog'
import { useHistoricalRoute } from './hooks/useHistoricalRoute'
import styles from './App.module.css'
import { useThemePreference } from './hooks/useThemePreference'
import { usePlanner } from './planner/usePlanner'
import { JourneyForm } from './planner/JourneyForm'
import { JourneyResults } from './planner/JourneyResults'
import { optionJourney } from './planner/types'
import type { Endpoint } from './planner/types'

const themeOptions = {
  light: {
    label: 'Claro',
    icon: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5" /></>,
  },
  dark: {
    label: 'Oscuro',
    icon: <path d="M20.9 13.4A9 9 0 0 1 10.6 3.1a9 9 0 1 0 10.3 10.3Z" />,
  },
}

export default function App(): ReactElement {
  const [mode, setMode] = useState<'explore'|'plan'>('plan')
  const [menuOpen, setMenuOpen] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  const theme = useThemePreference()
  const nextAppearance = theme.appearance === 'dark' ? 'light' : 'dark'
  const nextTheme = themeOptions[nextAppearance]
  const planner = usePlanner()
  const [editingRequest, setEditingRequest] = useState<number | null>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const [picking, setPicking] = useState<Endpoint | null>(null)
  const [mapOnly, setMapOnly] = useState(false)
  const [routeDetailsOpen, setRouteDetailsOpen] = useState(false)
  const selected = planner.state.status === 'ready' ? planner.state.result.alternatives.find(item => optionJourney(item).id === planner.state.selectedId) : undefined
  const alternative = selected ? optionJourney(selected) : null
  const summary = alternative && editingRequest !== planner.state.requestId

  function openPlanner() {
    setMenuOpen(false)
    setMapOnly(false)
    setMode('plan')
  }

  function editSearch() {
    setMapOnly(false)
    setEditingRequest(planner.state.requestId)
    requestAnimationFrame(() => document.getElementById('planner-origin')?.focus())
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
        <div className={styles.headerContent} data-menu-open={menuOpen} onKeyDown={event => {
          if (event.key === 'Escape' && menuOpen) {
            setMenuOpen(false)
            menuButton.current?.focus()
          }
        }}>
          <button type="button" className={styles.menuToggle} ref={menuButton}
            aria-label="Menú de navegación" aria-expanded={menuOpen} aria-controls="menu-movil"
            onClick={() => setMenuOpen(open => !open)}>
            <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M4 6h16" /><path d="M4 12h16" /><path d="M4 18h16" />
            </svg>
          </button>
          <a className={styles.brand} href={import.meta.env.BASE_URL} onClick={event => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
            event.preventDefault()
            openPlanner()
          }}>
            <span className={styles.brandMark} aria-hidden="true" />
            Rutas Duitama
          </a>
          <span className={styles.currentView}>{mode === 'plan' ? 'Planear viaje' : 'Explorar rutas'}</span>
          <div id="menu-movil" className={styles.headerMenu}>
          <nav className={styles.modes} aria-label="Modo de consulta">
            <button type="button" aria-pressed={mode === 'plan'} onClick={() => {
              if (menuOpen) menuButton.current?.focus()
              openPlanner()
            }}>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="6" cy="5" r="2" /><circle cx="18" cy="19" r="2" />
                <path d="M8 5h7.5a3.5 3.5 0 0 1 0 7h-7a3.5 3.5 0 0 0 0 7H16" />
              </svg>
              Planear viaje
            </button>
            <button type="button" aria-pressed={mode === 'explore'} onClick={() => {
              setMenuOpen(false)
              if (menuOpen) menuButton.current?.focus()
              planner.cancel()
              setPicking(null)
              setMapOnly(false)
              setRouteDetailsOpen(false)
              setMode('explore')
            }}>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15" />
              </svg>
              Explorar rutas
            </button>
          </nav>
          </div>
          <button type="button" className={styles.themeToggle}
            aria-label={`Cambiar a modo ${nextTheme.label.toLowerCase()}`}
            onClick={() => theme.choosePreference(nextAppearance)}>
            <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              {nextTheme.icon}
            </svg>
          </button>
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
        <div className={styles.layout} data-mode={mode} data-map-only={mapOnly || !!picking} data-show-results={!!summary} data-route-details={routeDetailsOpen} data-planner-status={planner.state.status}>
          <section className={styles.selection} aria-labelledby="selection-heading" hidden={mode!=='explore'}>
            <h2 id="selection-heading">Elige un recorrido</h2>
            {catalog && entry && <div className={styles.controls}>
              <div>
                <label htmlFor="route-code">Ruta histórica</label>
                <RouteAutocomplete id="route-code" value={entry.route_code}
                  options={routeCodes(catalog).map(code => ({
                    value: code, label: code,
                    search: [code, ...catalog.routes.filter(item => item.route_code === code)
                      .flatMap(item => [sourceLabel(item.from), sourceLabel(item.to)])].join(' '),
                  }))}
                  onSelect={code => {
                    const first = catalog.routes.find(item => item.route_code === code)
                    if (first && code !== entry.route_code) setSelectedId(first.id)
                  }} />
              </div>
              <div>
                <label htmlFor="route-direction">Sentido del recorrido</label>
                <RouteAutocomplete key={entry.route_code} id="route-direction" value={entry.id}
                  options={catalog.routes.filter(item => item.route_code === entry.route_code).map(item => ({
                    value: item.id, label: `${item.id} · ${sourceLabel(item.from)} → ${sourceLabel(item.to)}`,
                  }))}
                  onSelect={setSelectedId} />
              </div>
            </div>}
            <p className={styles.loadStatus} role="status" aria-live="polite" aria-atomic="true">{statusMessage}</p>
            {(catalogLoad.state.status === 'error' || state.status === 'error') && (
              <Button className={styles.retry} type="button" onClick={catalogLoad.state.status === 'error' ? catalogLoad.retry : retry}>Reintentar carga</Button>
            )}
            <p className={styles.selectionNote}>Los trazados registrados son una referencia histórica. Los horarios y las condiciones actuales del servicio están sin confirmar.</p>
            {(route || state.status === 'needs_review') && <button type="button" className={styles.mobileAction} onClick={() => setRouteDetailsOpen(true)}>Detalle del recorrido</button>}
          </section>
          {mode === 'plan' && <div className={styles.searchPanel}>
            {summary ? (
              <section className={styles.summary} aria-label="Búsqueda actual">
                <div className={styles.summaryHeader}>
                  <h2>Tu viaje</h2>
                  <Button type="button" size="2" variant="soft" onClick={editSearch}>Editar búsqueda</Button>
                </div>
                <dl className={styles.summaryPlaces}>
                  <div><dt>Origen</dt><dd>{planner.state.origin.chosen?.label}</dd></div>
                  <div><dt>Destino</dt><dd>{planner.state.destination.chosen?.label}</dd></div>
                </dl>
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
            {summary && <div className={styles.sheetActions}>
              <button type="button" className={styles.mobileAction} onClick={editSearch}>Editar búsqueda</button>
              <button type="button" className={styles.mobileAction} onClick={() => setMapOnly(true)}>Ver mapa</button>
            </div>}
            <JourneyResults planner={planner} />
          </div>}
          {mode === 'explore' && entry && (route || state.status === 'needs_review') && (
            <div className={styles.details}>
              <button type="button" className={styles.mobileAction} onClick={() => setRouteDetailsOpen(false)}>Volver a recorridos</button>
              <RouteDetails entry={entry} route={route} />
            </div>
          )}
          {(picking || mapOnly) && <button type="button" className={`${styles.mobileAction} ${styles.returnToPanel}`} onClick={() => {
            if (picking) stopPicking()
            setMapOnly(false)
          }}>{picking ? 'Cancelar selección en mapa' : 'Ver alternativas'}</button>}
        </div>
      </main>
      <footer className={styles.footer}>
        <p>El mapa no confirma si los puntos de abordaje y descenso son seguros o permitidos.</p>
        <p>Datos históricos: <a href="https://www.openstreetmap.org/copyright">© colaboradores de OpenStreetMap</a>, bajo <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a>.</p>
      </footer>
    </Theme>
  )
}
