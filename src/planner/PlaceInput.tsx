import type { Endpoint } from './types'
import type { Planner } from './usePlanner'
import styles from './Planner.module.css'
export function PlaceInput({planner,endpoint}:{planner:Planner;endpoint:Endpoint}) {
 const s = planner.state[endpoint], label = endpoint === 'origin' ? 'Origen' : 'Destino'
 return <form className={styles.place} onSubmit={e=>{e.preventDefault();void planner.search(endpoint)}}>
  <label htmlFor={`planner-${endpoint}`}>{label}</label>
  <input id={`planner-${endpoint}`} value={s.text} maxLength={120} autoComplete="off" onChange={e=>planner.edit(endpoint,e.target.value)} />
  <button type="submit" disabled={s.status==='loading' || s.text.trim().length<3}>Buscar {label.toLowerCase()}</button>
  {s.chosen && <p>Lugar confirmado</p>}
  <p role="status">{s.status==='loading' ? 'Buscando lugares…' : s.status==='error' ? s.message : s.status==='ready' && !s.places.length ? 'No se encontraron lugares.' : ''}</p>
  {!!s.places.length && <ul>{s.places.map(place=><li key={place.id}><button type="button" onClick={()=>planner.choose(endpoint,place)}>Confirmar {place.label}</button></li>)}</ul>}
 </form>
}
