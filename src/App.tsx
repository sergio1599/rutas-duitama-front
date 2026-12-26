import { Button, Theme } from '@radix-ui/themes'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { RouteAutocomplete } from './components/RouteAutocomplete'
import { RouteDetails } from './components/RouteDetails'
import { RouteViewport } from './components/RouteViewport'
import { initialRoute, routeCodes, sourceLabel } from './data/catalog'
import { useCatalogNavigation } from './hooks/useCatalogNavigation'
import { useRouteFavorites } from './hooks/useRouteFavorites'
import { useHistoricalCatalog } from './hooks/useHistoricalCatalog'
import { useHistoricalRoute } from './hooks/useHistoricalRoute'
import { useI18n } from './i18n'
import { LanguageSwitcher } from './components/LanguageSwitcher'
import styles from './App.module.css'
import { useThemePreference } from './hooks/useThemePreference'
import { placeLabel } from './planner/placeLabel'
import { GooglePlaceInput } from './planner/GooglePlaceInput'
import { googlePlacePrefix } from './planner/googlePlaces'
import { usePlanner } from './planner/usePlanner'
import { JourneyForm } from './planner/JourneyForm'
import { JourneyResults } from './planner/JourneyResults'
import { operatorName } from './data/routeOperators'
import { optionJourney } from './planner/types'
import type { Endpoint } from './planner/types'
import { PwaInstallButton, PwaStatus } from './pwa/PwaControls'
import { usePwa } from './pwa/usePwa'
import { TripBar } from './location/TripBar'
import { useLiveLocation } from './location/useLiveLocation'
import { useTrip, useTripPresence } from './location/useTrip'

const themeIcons = {
  light: {
    icon: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5" /></>,
  },
  dark: {
    icon: <path d="M20.9 13.4A9 9 0 0 1 10.6 3.1a9 9 0 1 0 10.3 10.3Z" />,
  },
}

type AppProps = { pwaRegistration?: Promise<ServiceWorkerRegistration | undefined> }

export default function App({ pwaRegistration }: AppProps = {}): ReactElement {
  const pwa = usePwa(pwaRegistration)
  const { mode, selectedId, navigate } = useCatalogNavigation()
  const { favorites, toggle: toggleFavorite } = useRouteFavorites()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuButton = useRef<HTMLButtonElement>(null)
  const theme = useThemePreference()
  const nextAppearance = theme.appearance === 'dark' ? 'light' : 'dark'
  const nextTheme = themeIcons[nextAppearance]
  const { t } = useI18n()
  const planner = usePlanner()
  const [editingSearch, setEditingSearch] = useState(false)
  const viewport = useRef<HTMLDivElement>(null)
  const [picking, setPicking] = useState<Endpoint | null>(null)
  const [mapOnly, setMapOnly] = useState(false)
  const [routeDetailsOpen, setRouteDetailsOpen] = useState(false)
  const selected = planner.state.status === 'ready' ? planner.state.result.alternatives.find(item => optionJourney(item).id === planner.state.selectedId) : undefined
  const alternative = selected ? optionJourney(selected) : null
  const firstBus = alternative && ('first' in alternative ? alternative.first : alternative)
  const firstRouteLabel = firstBus && (alternative && 'second' in alternative ? [firstBus, alternative.second] : [firstBus])
    .map(bus => t.results.routeLabel(bus.route_code, operatorName(bus), bus.direction)).join(' → ')
  const summary = alternative && !editingSearch
  // High accuracy follows the trip one render later: the trip needs the location and the location
  // the trip, so the flag lives in its own state.
  const [tracking, setTracking] = useState(false)
  const live = useLiveLocation({ highAccuracy: tracking })
  const trip = useTrip(alternative, live.fix)
  useEffect(() => setTracking(trip.active), [trip.active])
  const [following, setFollowing] = useState(true)
  const tripBar = useTripPresence(trip.active ? alternative : null, trip.progress, mode === 'plan')
  // Set by "Finalizar viaje": once the bar has left, focus returns to the selected card.
  const focusCardAfterTrip = useRef(false)

  function startTrip() {
    focusCardAfterTrip.current = false
    trip.start()
    setFollowing(true)
    setMapOnly(false)
    setPicking(null)
    setMenuOpen(false)
    // preventScroll: the bar is still sliding in, so a scroll-into-view would move its panel and
    // Safari keeps that offset after the slide, leaving the bar out of view.
    requestAnimationFrame(() => document.getElementById('viaje')?.focus({ preventScroll: true }))
  }
  function finishTrip() {
    focusCardAfterTrip.current = true
    trip.finish()
  }
  // The trip view (phone layout, header) lasts as long as the bar, exit included, so nothing jumps mid-exit.
  const tripBarShown = tripBar.shown !== null
  // After the commit that brings the list back (a frame callback can run before it).
  useLayoutEffect(() => {
    if (tripBarShown || !focusCardAfterTrip.current) return
    focusCardAfterTrip.current = false
    document.querySelector<HTMLElement>('#alternativas [aria-pressed=true]')?.focus()
  }, [tripBarShown])

  function openPlanner() {
    setPicking(null)
    setEditingSearch(false)
    setMenuOpen(false)
    setMapOnly(false)
    navigate('plan')
  }

  function editSearch() {
    trip.finish()
    setMapOnly(false)
    setEditingSearch(true)
    requestAnimationFrame(() => document.getElementById('planner-origin')?.focus())
  }
  function stopPicking() {
    if (picking) document.getElementById(`pick-${picking}`)?.focus()
    setPicking(null)
  }

  const catalogLoad = useHistoricalCatalog()
  const catalog = catalogLoad.state.status === 'ready' ? catalogLoad.state.catalog : null
  const entry = catalog ? catalog.routes.find(item => item.id === selectedId) ?? initialRoute(catalog) : null
  const favoriteEntries = catalog?.routes.filter(item => favorites.includes(item.id)) ?? []
  const { state, retry } = useHistoricalRoute(entry)
  const route = state.status === 'ready' ? state.route : null
  const statusMessage = catalogLoad.state.status === 'loading' ? t.app.loadingCatalog
    : catalogLoad.state.status === 'error' ? catalogLoad.state.message
    : !entry ? t.app.noDirections
    : state.status === 'loading' ? t.app.loadingRoute(entry.id)
    : state.status === 'error' ? state.message
    : state.status === 'needs_review' ? t.app.needsReview(entry.id)
    : state.status === 'ready' ? t.app.routeReady(entry.id, state.route.from, state.route.to) : ''

  return (
    <Theme className={styles.app} appearance={theme.appearance} accentColor="blue" grayColor="slate" radius="medium">
      <a className={styles.skipLink} href="#contenido">{t.app.skipLink}</a>
      <header className={styles.header}>
        <div className={styles.headerContent} data-menu-open={menuOpen} data-trip={tripBarShown} onKeyDown={event => {
          if (event.key === 'Escape' && menuOpen) {
            setMenuOpen(false)
            menuButton.current?.focus()
          }
        }}>
          <button type="button" className={styles.menuToggle} ref={menuButton}
            aria-label={t.app.menu} aria-expanded={menuOpen} aria-controls="menu-movil"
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
          <span className={styles.currentView}>{tripBarShown ? t.trip.inProgress : mode === 'plan' ? t.app.plan : t.app.explore}</span>
          <div id="menu-movil" className={styles.headerMenu}>
          <nav className={styles.modes} aria-label={t.app.modes}>
            <button type="button" aria-pressed={mode === 'plan'} onClick={() => {
              if (menuOpen) menuButton.current?.focus()
              openPlanner()
            }}>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="6" cy="5" r="2" /><circle cx="18" cy="19" r="2" />
                <path d="M8 5h7.5a3.5 3.5 0 0 1 0 7h-7a3.5 3.5 0 0 0 0 7H16" />
              </svg>
              {t.app.plan}
            </button>
            <button type="button" aria-pressed={mode === 'explore'} onClick={() => {
              setMenuOpen(false)
              if (menuOpen) menuButton.current?.focus()
              trip.finish()
              planner.cancel()
              setPicking(null)
              setMapOnly(false)
              setRouteDetailsOpen(false)
              setEditingSearch(false)
              navigate('explore', entry?.id ?? null)
            }}>
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15" />
              </svg>
              {t.app.explore}
            </button>
          </nav>
          <PwaInstallButton pwa={pwa} className={styles.installAction}
            onPromptClosed={() => (menuOpen ? menuButton.current : document.getElementById('contenido'))?.focus()} />
          </div>
          <div className={styles.headerTools}>
            <LanguageSwitcher />
            <button type="button" className={styles.themeToggle}
              aria-label={nextAppearance === 'light' ? t.app.switchToLight : t.app.switchToDark}
              onClick={() => theme.choosePreference(nextAppearance)}>
              <svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                {nextTheme.icon}
              </svg>
            </button>
          </div>
        </div>
        <PwaStatus pwa={pwa} deferUpdate={trip.active} />
      </header>
      <main className={styles.main} id="contenido" tabIndex={-1}>
        <div className={styles.intro}>
          <div className={styles.introCopy}>
            <h1>{mode === 'explore' ? t.app.exploreTitle : t.app.planTitle}</h1>
            <p>{mode === 'explore' ? t.app.exploreLead : t.app.planLead}</p>
          </div>
          <p className={styles.notice}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" /><path d="M12 7.5v4.7l3 1.8" />
            </svg>
            {t.app.notice}
          </p>
        </div>
        <div className={styles.layout} data-mode={mode} data-map-only={mapOnly || !!picking} data-show-results={!!summary} data-route-details={routeDetailsOpen} data-planner-status={planner.state.status} data-trip={tripBarShown} data-editing={editingSearch}>
          <section className={styles.selection} aria-labelledby="selection-heading" hidden={mode!=='explore'}>
            <h2 id="selection-heading">{t.app.selectionHeading}</h2>
            {catalog && entry && <div className={styles.controls}>
              <div>
                <label htmlFor="route-code">{t.app.routeCode}</label>
                <RouteAutocomplete id="route-code" value={entry.route_code} quickFilter="Terminal"
                  options={routeCodes(catalog).map(code => ({
                    value: code, label: code,
                    search: [code, ...catalog.routes.filter(item => item.route_code === code)
                      .flatMap(item => [sourceLabel(item.from), sourceLabel(item.to)])].join(' '),
                  }))}
                  onSelect={code => {
                    const first = catalog.routes.find(item => item.route_code === code)
                    if (first && code !== entry.route_code) navigate('explore', first.id)
                  }} />
              </div>
              <div>
                <label htmlFor="route-direction">{t.app.routeDirection}</label>
                <RouteAutocomplete key={entry.route_code} id="route-direction" value={entry.id}
                  options={catalog.routes.filter(item => item.route_code === entry.route_code).map(item => ({
                    value: item.id, label: `${item.id} · ${sourceLabel(item.from)} → ${sourceLabel(item.to)}`,
                  }))}
                  onSelect={id => navigate('explore', id)} />
              </div>
            </div>}
            {entry && <div className={styles.catalogFavorites}>
              <Button type="button" size="2" variant="soft" aria-pressed={favorites.includes(entry.id)}
                onClick={() => toggleFavorite(entry.id)}>
                {favorites.includes(entry.id) ? t.catalog.removeFavorite : t.catalog.addFavorite}
              </Button>
              {favoriteEntries.length > 0 && <details>
                <summary>{t.catalog.favorites}</summary>
                <ul>
                  {favoriteEntries.map(item => <li key={item.id}>
                    <Button type="button" size="2" variant="ghost" onClick={() => navigate('explore', item.id)}>
                      {item.id} · {sourceLabel(item.from)} → {sourceLabel(item.to)}
                    </Button>
                  </li>)}
                </ul>
              </details>}
            </div>}
            <p className={styles.loadStatus} role="status" aria-live="polite" aria-atomic="true">{statusMessage}</p>
            {(catalogLoad.state.status === 'error' || state.status === 'error') && (
              <Button className={styles.retry} type="button" onClick={catalogLoad.state.status === 'error' ? catalogLoad.retry : retry}>{t.app.retryLoad}</Button>
            )}
            <p className={styles.selectionNote}>{t.app.selectionNote}</p>
            {(route || state.status === 'needs_review') && <button type="button" className={styles.mobileAction} onClick={() => setRouteDetailsOpen(true)}>{t.app.routeDetails}</button>}
          </section>
          {mode === 'plan' && <div className={styles.searchPanel}>
            {summary ? (
              <section className={styles.summary} aria-label={t.app.currentSearch}>
                <div className={styles.summaryHeader}>
                  <h2>{t.app.yourTrip}</h2>
                  <Button type="button" size="2" variant="soft" onClick={editSearch}>{t.app.editSearch}</Button>
                </div>
                <dl className={styles.summaryPlaces}>
                  {(['origin', 'destination'] as const).map(endpoint => {
                    const place = planner.state[endpoint].chosen
                    const labelId = `trip-summary-${endpoint}`
                    return <div key={endpoint}>
                      <dt id={labelId}>{t.app[endpoint]}</dt>
                      <dd>{place && (pwa.online && place.id.startsWith(googlePlacePrefix)
                        ? <GooglePlaceInput key={place.id} labelId={labelId} placeholder=""
                            selectedId={place.id.slice(googlePlacePrefix.length)}
                            fallbackLabel={placeLabel(place, t)} onEdit={editSearch} />
                        : placeLabel(place, t))}</dd>
                    </div>
                  })}
                </dl>
              </section>
            ) : <JourneyForm onSearch={() => setEditingSearch(false)} planner={planner} online={pwa.online} picking={picking} onPick={endpoint => {
              if (!endpoint) {
                stopPicking()
                return
              }
              planner.cancel()
              setPicking(endpoint)
              viewport.current?.querySelector<HTMLElement>('[data-route-map], .leaflet-container')?.focus()
            }} />}
          </div>}
          <div className={styles.viewport} ref={viewport}>
            <RouteViewport online={pwa.online} route={route} appearance={theme.appearance} plannerOverlay={mode === 'plan' ? { origin: planner.state.origin.chosen?.point ?? null, destination: planner.state.destination.chosen?.point ?? null, alternative, picking } : undefined} onPick={point => {
              if (!picking) return
              planner.choose(picking, { id: `map-${picking}`, label: t.app.mapPoint, point })
              stopPicking()
            }} onAssign={tripBarShown || planner.state.status === 'loading' ? undefined : (endpoint, point) => {
              planner.choose(endpoint, { id: `map-${endpoint}`, label: t.app.mapPoint, point })
              document.getElementById(`planner-${endpoint}`)?.focus({ preventScroll: true })
            }} location={live} follow={trip.active ? { active: following, onChange: setFollowing } : null} />
          </div>
          {tripBar.shown && <div className={styles.tripPanel}>
            <TripBar className={styles.tripSheet} journey={tripBar.shown.journey} progress={tripBar.shown.progress} location={live}
              onFinish={finishTrip} closing={tripBar.closing} onExited={tripBar.done} />
          </div>}
          {mode === 'plan' && !tripBar.shown && <div className={styles.results} id="alternativas" tabIndex={-1}>
            {summary && <div className={styles.sheetActions}>
              <button type="button" className={`${styles.mobileAction} ${styles.secondarySheetAction}`} onClick={editSearch}
                aria-label={t.app.editSearch} title={t.app.editSearch}>
                {t.app.editSearch}
              </button>
              <button type="button" className={`${styles.mobileAction} ${styles.secondarySheetAction}`} onClick={() => {
                  setMapOnly(true)
                  requestAnimationFrame(() => viewport.current?.querySelector<HTMLElement>('[data-route-map], .leaflet-container')?.focus({ preventScroll: true }))
                }}
                aria-label={t.app.viewMap} title={t.app.viewMap}>
                {t.app.viewMap}
              </button>
              <button type="button" className={`${styles.mobileAction} ${styles.startAction}`} onClick={startTrip}>{t.trip.start}</button>
            </div>}
            <JourneyResults planner={planner} onStartTrip={startTrip} />
          </div>}
          {mode === 'explore' && entry && (route || state.status === 'needs_review') && (
            <div className={styles.details}>
              <button type="button" className={styles.mobileAction} onClick={() => setRouteDetailsOpen(false)}>{t.app.backToRoutes}</button>
              <RouteDetails entry={entry} route={route} />
            </div>
          )}
          {(picking || mapOnly) && !trip.active && <button type="button" className={`${styles.mobileAction} ${styles.returnToPanel}`}
            aria-label={picking ? t.app.cancelMapPick : t.app.viewAlternatives} onClick={() => {
            if (picking) stopPicking()
            else requestAnimationFrame(() => document.querySelector<HTMLElement>('#alternativas [aria-pressed=true]')?.focus({ preventScroll: true }))
            setMapOnly(false)
          }}>
            {mapOnly && !picking && firstRouteLabel && <span className={styles.returnRoute}>{firstRouteLabel}</span>}
            {picking ? t.app.cancelMapPick : t.app.viewAlternatives}
          </button>}
        </div>
      </main>
      <footer className={styles.footer}>
        <p>{t.app.footerSafety}</p>
        <p>{t.app.footerDataPrefix} <a href="https://www.openstreetmap.org/copyright">{t.app.footerDataContributors}</a>, {t.app.footerDataLicense} <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a>.</p>
      </footer>
    </Theme>
  )
}
