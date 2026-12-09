import { useEffect, useId, useRef, useState } from 'react'
import { operatorFamily, operatorName } from '../data/routeOperators'
import { optionJourney } from './types'
import type { BusSection, JourneyOption } from './types'
import type { Planner } from './usePlanner'
import styles from './Planner.module.css'

const outcomes = {
  no_journey: 'No se encontró un viaje para estos puntos. Prueba ajustarlos sobre una calle en el mapa.',
  outside_coverage: 'Los puntos están fuera de la cobertura del catálogo.',
  points_too_close: 'Los puntos están demasiado cerca para buscar un viaje en buseta.',
  ready: '',
}

function routeLabel(section: BusSection) {
  return `Ruta ${section.route_code} · ${operatorName(section)} · sentido ${section.direction}`
}

function distance(meters: number) {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(meters)} m`
}

function StopDetails({ label }: { label: string }) {
  return <p>{label}: consulta el punto señalado en el mapa.</p>
}

function SectionDetails({ section }: { section: BusSection }) {
  return <div>
    <p><strong>{routeLabel(section)}</strong></p>
    <StopDetails label="Abordaje sugerido" />
    <StopDetails label="Descenso sugerido" />
    <p>Abordaje y descenso sugeridos; acceso y parada sin confirmar. Separación respecto al trazado: {section.boarding.gap_m.toFixed(1)} m / {section.alighting.gap_m.toFixed(1)} m.</p>
  </div>
}

function JourneyCard({ option, selected, expanded, onToggle }: {
  option: JourneyOption
  selected: boolean
  expanded: boolean
  onToggle: () => void
}) {
  const walkId = useId()
  const detailsId = useId()
  const journey = optionJourney(option)
  const sections = option.kind === 'transfer' ? [option.first, option.second] : [option.journey]
  const walkTotal = journey.legs.reduce((total, leg) => total + (leg.kind === 'walk' ? leg.distance_m : 0), 0)

  return <li data-journey-expanded={expanded}>
    <button type="button" className={styles.alternative} data-operator-family={option.kind === 'direct' ? operatorFamily(option.journey) : undefined}
      aria-label={sections.map(routeLabel).join(' → ')} aria-pressed={selected} aria-describedby={walkId} aria-expanded={expanded}
      aria-controls={expanded ? detailsId : undefined} onClick={onToggle}>
      <span className={styles.cardRoutes}>
        {sections.map(section => <span className={styles.cardRoute} key={section.pattern_id}>
          <span className={styles.routePill} data-operator-family={operatorFamily(section)}>{section.route_code}</span>
          <span className={styles.routeInfo}>
            <span className={styles.operatorName}>{operatorName(section)}</span>
            <span className={styles.direction}>Sentido {section.direction}</span>
          </span>
        </span>)}
      </span>
      <span className={styles.cardMeta}>
        <span className={styles.walkTotal} id={walkId}>{distance(walkTotal)} a pie</span>
        <span className={styles.activeHint} aria-hidden="true">{selected && 'En el mapa'}</span>
      </span>
    </button>
    {expanded && <div className={styles.activeTrip} id={detailsId}>
      <h3>Tramos del viaje</h3>
      <ol className={styles.legs} role="list" aria-label="Tramos en orden">
        {journey.legs.map((leg, index) => {
          const route = leg.kind === 'bus' ? sections[index === 3 ? 1 : 0] : null
          const label = route ? `Buseta ${route.route_code}` : index === 0 ? 'Caminata de entrada' : index === 2 && option.kind === 'transfer' ? 'Transbordo a pie' : 'Caminata de salida'
          return <li key={index} data-operator-family={route ? operatorFamily(route) : undefined} data-leg={leg.kind === 'walk' ? 'walk' : index === 1 ? 'bus-one' : 'bus-two'}>
            <span>{label}{route && <small>{operatorName(route)} · sentido {route.direction}</small>}</span>
            <strong>{distance(leg.distance_m)}</strong>
          </li>
        })}
      </ol>
      <details className={styles.stopDetails}>
        <summary>Detalles de abordaje y descenso</summary>
        {sections.map(section => <SectionDetails key={section.pattern_id} section={section} />)}
        <p>El camino a pie puede empezar o terminar en una calle cercana al lugar elegido. La distancia mostrada corresponde al tramo dibujado en el mapa.</p>
      </details>
    </div>}
  </li>
}

export function JourneyResults({ planner }: { planner: Planner }) {
  const { state } = planner
  const groupId = useId()
  const resultsRef = useRef<HTMLElement>(null)
  const [disclosure, setDisclosure] = useState<{ requestId: number; id: string | null }>()
  const selectedId = state.status === 'ready' ? state.selectedId : null
  const expandedId = disclosure?.requestId === state.requestId ? disclosure.id : selectedId

  useEffect(() => {
    if (!expandedId) return
    const closeOutside = (event: MouseEvent) => {
      if (event.target instanceof Node &&
          !resultsRef.current?.contains(event.target)) {
        setDisclosure({ requestId: state.requestId, id: null })
      }
    }
    document.addEventListener('click', closeOutside, true)
    return () => document.removeEventListener('click', closeOutside, true)
  }, [expandedId, state.requestId])
  const message = state.status === 'loading' ? 'Buscando viajes…'
    : state.status === 'error' ? state.message
    : state.status === 'ready' ? state.result.outcome === 'no_journey' && (state.result.search_limited || state.result.provider_incomplete)
      ? 'No pudimos verificar un viaje completo entre estos puntos en esta búsqueda.'
      : outcomes[state.result.outcome]
    : 'Elige el origen y el destino para buscar.'
  const options = state.status === 'ready' ? state.result.alternatives : []
  const groups = [
    { kind: 'direct', label: 'Viajes directos', options: options.filter(option => option.kind === 'direct') },
    { kind: 'transfer', label: 'Con transbordo', options: options.filter(option => option.kind === 'transfer') },
  ].filter(group => group.options.length > 0)

  return <section ref={resultsRef} className={styles.results} data-status={state.status} aria-label="Resultados del viaje">
    <div className={styles.resultsHeader}>
      {options.length > 0 && <h2>Alternativas de viaje</h2>}
      <p className={styles.fieldMessage} role="status" aria-live="polite">{message || (options.length > 0 ? `${options.length} ${options.length === 1 ? 'alternativa disponible' : 'alternativas disponibles'}` : '')}</p>
    </div>
    {state.status === 'ready' && <>
      {(state.result.search_limited || state.result.provider_incomplete) && <div className={styles.searchNotice}>
        {state.result.search_limited && <p>{state.result.outcome === 'no_journey'
          ? 'Evaluamos solo parte de las combinaciones posibles.'
          : 'La búsqueda fue limitada; puede haber otras alternativas.'}</p>}
        {state.result.provider_incomplete && <p>El proveedor no pudo comprobar todas las caminatas.</p>}
      </div>}
      {groups.map(group => <div className={styles.alternativeGroup} key={group.kind}>
        <div className={styles.groupHeader}>
          <h3 id={`${groupId}-${group.kind}`}>{group.label}</h3>
          <span className={styles.groupCount} aria-hidden="true">{group.options.length}</span>
        </div>
        <ul className={styles.alternatives} role="list" aria-labelledby={`${groupId}-${group.kind}`}>
          {group.options.map(option => {
            const id = optionJourney(option).id
            return <JourneyCard key={id} option={option} selected={selectedId === id}
              expanded={expandedId === id} onToggle={() => {
                planner.select(id)
                setDisclosure({ requestId: state.requestId, id: expandedId === id ? null : id })
              }} />
          })}
        </ul>
      </div>)}
    </>}
  </section>
}
