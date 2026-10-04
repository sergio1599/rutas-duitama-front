import type { Planner } from './usePlanner'
import styles from './Planner.module.css'
const outcomes = {no_direct:'No se encontró un viaje directo dentro del límite elegido.',outside_coverage:'Los puntos están fuera de la cobertura del catálogo.',points_too_close:'Los puntos están demasiado cerca para buscar un viaje en buseta.',ready:''}
export function JourneyResults({planner}:{planner:Planner}) {
 const s=planner.state
 return <section className={styles.results} aria-label="Resultados del viaje">
  <p role="status" aria-live="polite">{s.status==='loading' ? 'Buscando viajes directos…' : s.status==='error' ? s.message : s.status==='ready' ? outcomes[s.result.outcome] : 'Confirma origen y destino para buscar.'}</p>
  {s.status==='ready' && <>
   {s.result.search_limited && <p>La búsqueda fue limitada; puede haber otras alternativas.</p>}
   {s.result.provider_incomplete && <p>El proveedor no pudo comprobar todas las caminatas.</p>}
   <ul>{s.result.alternatives.map(a=><li key={a.id}><button type="button" aria-pressed={s.selectedId===a.id} onClick={()=>planner.select(a.id)}>Ruta {a.route_code} · sentido {a.direction}</button><p>Caminata de entrada: {Math.round(a.legs[0].distance_m)} m · Buseta: {Math.round(a.legs[1].distance_m)} m · Caminata de salida: {Math.round(a.legs[2].distance_m)} m</p><p>Abordaje y descenso sugeridos; acceso y parada sin confirmar. Separación respecto al trazado: {a.boarding.gap_m.toFixed(1)} m / {a.alighting.gap_m.toFixed(1)} m.</p></li>)}</ul>
  </>}
  <p>Recorrido histórico de 2016. Operación actual sin confirmar. Estos resultados no garantizan puntos seguros o permitidos.</p>
 </section>
}
