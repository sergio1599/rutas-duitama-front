import { Button } from '@radix-ui/themes'
import { useEffect, useRef, useState } from 'react'
import type { Endpoint, Place } from './types'
import type { Planner } from './usePlanner'
import styles from './Planner.module.css'
type Props = {
 planner: Planner
 endpoint: Endpoint
 picking?: Endpoint | null
 onPick?: (endpoint: Endpoint) => void
}
export function PlaceInput({ planner, endpoint, picking, onPick }: Props) {
 const s = planner.state[endpoint], label = endpoint === 'origin' ? 'Origen' : 'Destino'
 const [highlight,setHighlight] = useState<{index:number;revision:number}|null>(null)
 const [dismissedRevision,setDismissedRevision] = useState<number|null>(null)
 const active = highlight?.revision === s.revision ? highlight.index : -1
 const search = useRef(planner.search); search.current = planner.search
 useEffect(()=>{
  if (s.chosen || s.text.trim().length < 3) return
  const timer = setTimeout(()=>void search.current(endpoint),400)
  return ()=>clearTimeout(timer)
 },[endpoint,s.text,s.chosen,s.revision])
 const expanded = !!s.places.length && !s.chosen && dismissedRevision!==s.revision
 function select(place: Place) {
  setHighlight(null)
  setDismissedRevision(null)
  planner.choose(endpoint, place)
 }
 return <div className={styles.place}>
  <label data-endpoint={endpoint} htmlFor={`planner-${endpoint}`}>{label}</label>
  <input id={`planner-${endpoint}`} role="combobox" aria-autocomplete="list" aria-expanded={expanded} aria-controls={`planner-${endpoint}-list`} aria-activedescendant={expanded && active>=0 && active<s.places.length ? `planner-${endpoint}-option-${active}` : undefined}
   placeholder={endpoint === 'origin' ? '¿Desde dónde sales?' : '¿A dónde vas?'} value={s.text} maxLength={120} autoComplete="off" onChange={e=>{setHighlight(null);setDismissedRevision(null);planner.edit(endpoint,e.target.value)}}
   onFocus={()=>setDismissedRevision(null)}
   onKeyDown={e=>{
    if (e.key==='Escape') {setDismissedRevision(s.revision);setHighlight(null)}
    if (s.places.length && !s.chosen && (e.key==='ArrowDown' || e.key==='ArrowUp')) {
     e.preventDefault()
     setDismissedRevision(null)
     const index = e.key==='ArrowDown' ? (active+1)%s.places.length : (active<=0 ? s.places.length-1 : active-1)
     setHighlight({index,revision:s.revision})
    }
    if (expanded && e.key==='Enter' && active>=0 && active<s.places.length) {e.preventDefault();select(s.places[active])}
   }} />
  <div className={styles.placeActions}>
   {s.chosen && <span className={styles.confirmed}>Lugar elegido</span>}
   {onPick && <Button id={`pick-${endpoint}`} type="button" size="2" variant={picking === endpoint ? 'solid' : 'outline'} aria-pressed={picking === endpoint} aria-label={`Elegir ${label.toLowerCase()} en el mapa`} onClick={() => onPick(endpoint)}>En el mapa</Button>}
  </div>
  {s.chosen && <details><summary>Coordenadas de {label.toLowerCase()}</summary><p>Latitud {s.chosen.point.lat.toFixed(6)}, longitud {s.chosen.point.lon.toFixed(6)}</p></details>}
  <p className={styles.fieldMessage} role="status">{s.status==='loading' ? 'Buscando lugares…' : s.status==='error' ? s.message : s.status==='ready' && !s.places.length ? 'No se encontraron lugares.' : ''}</p>
  <ul id={`planner-${endpoint}-list`} role="listbox" aria-label={`Sugerencias de ${label.toLowerCase()}`} hidden={!expanded}>{s.places.map((place,i)=><li id={`planner-${endpoint}-option-${i}`} role="option" aria-selected={active===i} key={place.id} onMouseDown={e=>e.preventDefault()} onClick={()=>select(place)}>{place.label}</li>)}</ul>
 </div>
}
