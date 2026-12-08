import { optionJourney } from './types'
import type { BusSection, Leg, SuggestedPoint } from './types'
import type { Planner } from './usePlanner'
import styles from './Planner.module.css'

const outcomes = {
  no_journey: 'No se encontró un viaje para estos puntos. Prueba ajustarlos sobre una calle en el mapa o cambiar el límite de caminata.',
  outside_coverage: 'Los puntos están fuera de la cobertura del catálogo.',
  points_too_close: 'Los puntos están demasiado cerca para buscar un viaje en buseta.',
  ready: '',
}

function routeLabel(section: BusSection) {
  return `Ruta ${section.route_code} · ${section.operator ?? 'Sin documentar'} · sentido ${section.direction}`
}

function distance(meters: number) {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(meters)} m`
}

function StopDetails({ label, stop }: { label: string; stop: SuggestedPoint }) {
  const { lat, lon } = stop.position.point
  return <p>{label}: latitud {lat.toFixed(6)}, longitud {lon.toFixed(6)}.</p>
}

function SectionDetails({ section }: { section: BusSection }) {
  return <>
    <StopDetails label="Abordaje sugerido" stop={section.boarding} />
    <StopDetails label="Descenso sugerido" stop={section.alighting} />
    <p>Abordaje y descenso sugeridos; acceso y parada sin confirmar. Separación respecto al trazado: {section.boarding.gap_m.toFixed(1)} m / {section.alighting.gap_m.toFixed(1)} m.</p>
  </>
}

function itineraryLabel(legs: Leg[], transfer: boolean) {
  const labels = transfer
    ? ['Caminata de entrada', 'primera buseta', 'caminata de transbordo', 'segunda buseta', 'caminata de salida']
    : ['Caminata de entrada', 'buseta', 'caminata de salida']
  return legs.map((leg, index) => `${labels[index]}: ${distance(leg.distance_m)}`).join('; ')
}

export function JourneyResults({ planner }: { planner: Planner }) {
  const state = planner.state
  const message = state.status === 'loading' ? 'Buscando viajes…'
    : state.status === 'error' ? state.message
    : state.status === 'ready' ? outcomes[state.result.outcome]
    : 'Confirma origen y destino para buscar.'

  return <section className={styles.results} aria-label="Resultados del viaje">
    <p role="status" aria-live="polite">{message}</p>
    {state.status === 'ready' && <>
      {state.result.search_limited && <p>La búsqueda fue limitada; puede haber otras alternativas.</p>}
      {state.result.provider_incomplete && <p>El proveedor no pudo comprobar todas las caminatas.</p>}
      {state.result.alternatives.length > 0 && <ul>
        {state.result.alternatives.map(option => {
          const journey = optionJourney(option)
          const sections = option.kind === 'transfer' ? [option.first, option.second] : [option.journey]
          const steps = journey.legs.map((leg, index) => {
            const label = leg.kind === 'bus' ? 'Buseta' : index === 2 && option.kind === 'transfer' ? 'Transbordo a pie' : 'Camina'
            return `${label} ${distance(leg.distance_m)}`
          })
          return <li key={journey.id}>
            <button type="button" aria-pressed={state.selectedId === journey.id} onClick={() => planner.select(journey.id)}>
              {sections.map(routeLabel).join(' → ')}
            </button>
            <p>{option.kind === 'transfer' ? '1 transbordo' : 'Directo · 0 transbordos'}</p>
            <p aria-label={itineraryLabel(journey.legs, option.kind === 'transfer')}>{steps.join(' → ')}</p>
            <details>
              <summary>Detalles de abordaje y descenso</summary>
              {sections.map(section => <div key={section.pattern_id}>
                {option.kind === 'transfer' && <p><strong>{routeLabel(section)}</strong></p>}
                <SectionDetails section={section} />
              </div>)}
              <p>Esta separación no representa una caminata comprobada. Los caminos pueden empezar o terminar hasta 15 m del lugar elegido; el acceso entre los puntos sigue sin confirmar.</p>
            </details>
          </li>
        })}
      </ul>}
    </>}

  </section>
}
