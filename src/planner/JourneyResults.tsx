import type { Planner } from './usePlanner'
import styles from './Planner.module.css'

const outcomes = {
  no_direct: 'No se encontró un viaje directo para estos puntos. Prueba ajustarlos sobre una calle en el mapa o cambiar el límite de caminata.',
  outside_coverage: 'Los puntos están fuera de la cobertura del catálogo.',
  points_too_close: 'Los puntos están demasiado cerca para buscar un viaje en buseta.',
  ready: '',
}

export function JourneyResults({ planner }: { planner: Planner }) {
  const state = planner.state
  const message = state.status === 'loading' ? 'Buscando viajes directos…'
    : state.status === 'error' ? state.message
    : state.status === 'ready' ? outcomes[state.result.outcome]
    : 'Confirma origen y destino para buscar.'

  return <section className={styles.results} aria-label="Resultados del viaje">
    <p role="status" aria-live="polite">{message}</p>
    {state.status === 'ready' && <>
      {state.result.search_limited && <p>La búsqueda fue limitada; puede haber otras alternativas.</p>}
      {state.result.provider_incomplete && <p>El proveedor no pudo comprobar todas las caminatas.</p>}
      <ul>
        {state.result.alternatives.map(alternative => <li key={alternative.id}>
          <button type="button" aria-label={`Ruta ${alternative.route_code} · sentido ${alternative.direction}`} aria-pressed={state.selectedId === alternative.id} onClick={() => planner.select(alternative.id)}>
            Ruta {alternative.route_code} · {alternative.operator ?? 'Sin documentar'} · sentido {alternative.direction}
          </button>
          <p aria-label={`Caminata de entrada: ${Math.round(alternative.legs[0].distance_m)} m; buseta: ${Math.round(alternative.legs[1].distance_m)} m; caminata de salida: ${Math.round(alternative.legs[2].distance_m)} m`}>
            Camina {Math.round(alternative.legs[0].distance_m)} m → Buseta {alternative.legs[1].distance_m >= 1000 ? `${(alternative.legs[1].distance_m / 1000).toFixed(1).replace('.',',')} km` : `${Math.round(alternative.legs[1].distance_m)} m`} → Camina {Math.round(alternative.legs[2].distance_m)} m
          </p>
          <details><summary>Detalles de abordaje y descenso</summary>
          <p>Abordaje sugerido: latitud {alternative.boarding.position.point.lat.toFixed(6)}, longitud {alternative.boarding.position.point.lon.toFixed(6)}.</p>
          <p>Descenso sugerido: latitud {alternative.alighting.position.point.lat.toFixed(6)}, longitud {alternative.alighting.position.point.lon.toFixed(6)}.</p>
          <p>Abordaje y descenso sugeridos; acceso y parada sin confirmar. Separación respecto al trazado: {alternative.boarding.gap_m.toFixed(1)} m / {alternative.alighting.gap_m.toFixed(1)} m.</p>
          <p>Esta separación no representa una caminata comprobada. Los caminos pueden empezar o terminar hasta 15 m del lugar elegido; el acceso entre los puntos sigue sin confirmar.</p>
          </details>
        </li>)}
      </ul>
    </>}

  </section>
}
