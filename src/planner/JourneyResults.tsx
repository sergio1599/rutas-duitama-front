import { optionJourney } from './types'
import type { BusSection, SuggestedPoint } from './types'
import type { Planner } from './usePlanner'
import styles from './Planner.module.css'

const outcomes = {
  no_journey: 'No se encontró un viaje para estos puntos. Prueba ajustarlos sobre una calle en el mapa o cambiar el límite de caminata.',
  outside_coverage: 'Los puntos están fuera de la cobertura del catálogo.',
  points_too_close: 'Los puntos están demasiado cerca para buscar un viaje en buseta.',
  ready: '',
}

const operatorNames = {
  A: 'Trans Tundama S.A.',
  B: 'Héroes LTDA',
  C: 'Tures SAS',
}

function operatorFamily(section: BusSection) {
  const family = section.route_code.charAt(0)
  return /^[ABC]\d+$/.test(section.route_code) ? family as keyof typeof operatorNames : undefined
}

function operatorName(section: BusSection) {
  const family = operatorFamily(section)
  return family ? operatorNames[family] : section.operator ?? 'Sin documentar'
}

function routeLabel(section: BusSection) {
  return `Ruta ${section.route_code} · ${operatorName(section)} · sentido ${section.direction}`
}

function distance(meters: number) {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(meters)} m`
}

function StopDetails({ label, stop }: { label: string; stop: SuggestedPoint }) {
  const { lat, lon } = stop.position.point
  return <p>{label}: latitud {lat.toFixed(6)}, longitud {lon.toFixed(6)}.</p>
}

function SectionDetails({ section }: { section: BusSection }) {
  return <div>
    <p><strong>{routeLabel(section)}</strong></p>
    <StopDetails label="Abordaje sugerido" stop={section.boarding} />
    <StopDetails label="Descenso sugerido" stop={section.alighting} />
    <p>Abordaje y descenso sugeridos; acceso y parada sin confirmar. Separación respecto al trazado: {section.boarding.gap_m.toFixed(1)} m / {section.alighting.gap_m.toFixed(1)} m.</p>
  </div>
}

export function JourneyResults({ planner, onSelect }: { planner: Planner; onSelect?: () => void }) {
  const { state } = planner
  const message = state.status === 'loading' ? 'Buscando viajes…'
    : state.status === 'error' ? state.message
    : state.status === 'ready' ? outcomes[state.result.outcome]
    : 'Elige el origen y el destino para buscar.'
  const options = state.status === 'ready' ? state.result.alternatives : []

  return <section className={styles.results} aria-label="Resultados del viaje" data-has-options={options.length > 0}>
    <p className={styles.fieldMessage} role="status" aria-live="polite">{message || (options.length > 0 ? `${options.length} ${options.length === 1 ? 'alternativa disponible' : 'alternativas disponibles'}` : '')}</p>
    {state.status === 'ready' && <>
      {state.result.search_limited && <p className={styles.searchNotice}>La búsqueda fue limitada; puede haber otras alternativas.</p>}
      {state.result.provider_incomplete && <p className={styles.searchNotice}>El proveedor no pudo comprobar todas las caminatas.</p>}
      {options.length > 0 && <>
        <h2>Alternativas de viaje</h2>
        <ul className={styles.alternatives}>
          {options.map((option, index) => {
            const journey = optionJourney(option)
            const sections = option.kind === 'transfer' ? [option.first, option.second] : [option.journey]
            const selected = state.selectedId === journey.id
            const walkTotal = journey.legs.reduce((total, leg) => total + (leg.kind === 'walk' ? leg.distance_m : 0), 0)
            const summaryId = `alternative-summary-${index}`
            return <li key={journey.id} data-option-kind={option.kind}>
              <button type="button" className={styles.alternative} data-operator-family={option.kind === 'direct' ? operatorFamily(option.journey) : undefined} aria-label={sections.map(routeLabel).join(' → ')} aria-pressed={selected} aria-describedby={`${summaryId} ${summaryId}-walk`} onClick={event => {
                planner.select(journey.id)
                if (event.detail > 0) onSelect?.()
              }}>
                <span className={styles.cardRoutes}>
                  {sections.map(section => <span className={styles.cardRoute} key={section.pattern_id}>
                    <span className={styles.routePill} data-operator-family={operatorFamily(section)}>{section.route_code}</span>
                    <span className={styles.operatorName}>{operatorName(section)}</span>
                  </span>)}
                </span>
                {selected && <span className={styles.activeHint} aria-hidden="true">En el mapa</span>}
                <span className={styles.tripType} id={summaryId}>{option.kind === 'transfer' ? '1 transbordo' : 'Directo · 0 transbordos'}</span>
                <span className={styles.walkTotal} id={`${summaryId}-walk`}>{distance(walkTotal)} a pie</span>
              </button>
            </li>
          })}
        </ul>
        {options.filter(option => optionJourney(option).id === state.selectedId).map(option => {
          const journey = optionJourney(option)
          const sections = option.kind === 'transfer' ? [option.first, option.second] : [option.journey]
          return <div className={styles.activeTrip} key={journey.id}>
            <h3>Tramos del viaje</h3>
            <ol className={styles.legs} aria-label="Tramos en orden">
              {journey.legs.map((leg, index) => {
                const route = leg.kind === 'bus' ? sections[index === 3 ? 1 : 0] : null
                const label = route ? `Buseta ${route.route_code}` : index === 0 ? 'Caminata de entrada' : index === 2 && option.kind === 'transfer' ? 'Transbordo a pie' : 'Caminata de salida'
                return <li key={index} data-leg={leg.kind === 'walk' ? 'walk' : index === 1 ? 'bus-one' : 'bus-two'}>
                  <span>{label}{route && <small>{operatorName(route)} · sentido {route.direction}</small>}</span>
                  <strong>{distance(leg.distance_m)}</strong>
                </li>
              })}
            </ol>
            <details className={styles.stopDetails}>
              <summary>Detalles de abordaje y descenso</summary>
              {sections.map(section => <SectionDetails key={section.pattern_id} section={section} />)}
              <p>Esta separación no representa una caminata comprobada. Los caminos pueden empezar o terminar hasta 15 m del lugar elegido; el acceso entre los puntos sigue sin confirmar.</p>
            </details>
          </div>
        })}
      </>}
    </>}
  </section>
}
