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
 const [pending,setPending] = useState<{place:Place;text:string;requestId:number}|null>(null), [active,setActive] = useState(-1), [dismissedRevision,setDismissedRevision] = useState<number|null>(null)
 const selected = pending && pending.text === s.text && pending.requestId === s.requestId ? pending.place : null
 const search = useRef(planner.search); search.current = planner.search
 useEffect(()=>{
  if (s.chosen || s.text.trim().length < 3 || selected) return
  const timer = setTimeout(()=>void search.current(endpoint),400)
  return ()=>clearTimeout(timer)
 },[endpoint,s.text,s.chosen,s.revision,selected])
 const expanded = !!s.places.length && !selected && dismissedRevision!==s.revision
 const select = (place:Place) => {setPending({place,text:s.text,requestId:s.requestId});setActive(-1);setDismissedRevision(null)}
 return <div className={styles.place}>
  <label data-endpoint={endpoint} htmlFor={`planner-${endpoint}`}>{label}</label>
  <input id={`planner-${endpoint}`} role="combobox" aria-autocomplete="list" aria-expanded={expanded} aria-controls={`planner-${endpoint}-list`} aria-activedescendant={expanded && active>=0 && active<s.places.length ? `planner-${endpoint}-option-${active}` : undefined}
   placeholder={endpoint === 'origin' ? '¿Desde dónde sales?' : '¿A dónde vas?'} value={selected?.label ?? s.text} maxLength={120} autoComplete="off" onChange={e=>{setPending(null);setActive(-1);setDismissedRevision(null);planner.edit(endpoint,e.target.value)}}
   onFocus={()=>setDismissedRevision(null)}
   onKeyDown={e=>{
    if (e.key==='Escape') {setDismissedRevision(s.revision);setActive(-1)}
    if (!!s.places.length && !selected && (e.key==='ArrowDown' || e.key==='ArrowUp')) {e.preventDefault();setDismissedRevision(null);setActive(i=>e.key==='ArrowDown' ? (i+1)%s.places.length : (i<=0 ? s.places.length-1 : i-1))}
    if (expanded && e.key==='Enter' && active>=0 && active<s.places.length) {e.preventDefault();select(s.places[active])}
   }} />
  <div className={styles.placeActions}>
   {!s.chosen && <Button type="button" size="2" variant="soft" disabled={!selected} onClick={()=>{if(selected){planner.choose(endpoint,selected);setPending(null)}}}>Confirmar {label.toLowerCase()}</Button>}
   {s.chosen && <span className={styles.confirmed}>Lugar confirmado</span>}
   {onPick && <Button id={`pick-${endpoint}`} type="button" size="2" variant={picking === endpoint ? 'solid' : 'outline'} aria-pressed={picking === endpoint} aria-label={`Elegir ${label.toLowerCase()} en el mapa`} onClick={() => onPick(endpoint)}>En el mapa</Button>}
  </div>
  {s.chosen && <details><summary>Coordenadas de {label.toLowerCase()}</summary><p>Latitud {s.chosen.point.lat.toFixed(6)}, longitud {s.chosen.point.lon.toFixed(6)}</p></details>}
  <p className={styles.fieldMessage} role="status">{s.status==='loading' ? 'Buscando lugares…' : s.status==='error' ? s.message : s.status==='ready' && !s.places.length ? 'No se encontraron lugares.' : selected ? 'Confirma el lugar elegido.' : ''}</p>
  <ul id={`planner-${endpoint}-list`} role="listbox" aria-label={`Sugerencias de ${label.toLowerCase()}`} hidden={!expanded}>{s.places.map((place,i)=><li id={`planner-${endpoint}-option-${i}`} role="option" aria-selected={active===i} key={place.id} onMouseDown={e=>e.preventDefault()} onClick={()=>select(place)}>{place.label}</li>)}</ul>
 </div>
}
