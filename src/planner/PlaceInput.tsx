import { Button } from '@radix-ui/themes'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Endpoint, Place } from './types'
import type { Planner } from './usePlanner'
import styles from './Planner.module.css'
import { useI18n } from '../i18n'
import { placeLabel } from './placeLabel'
import { GooglePlaceInput } from './GooglePlaceInput'
import { googlePlacePrefix, googlePlacesEnabled } from './googlePlaces'
type Props = {
 planner: Planner
 endpoint: Endpoint
 picking?: Endpoint | null
 onPick?: (endpoint: Endpoint) => void
 extraAction?: ReactNode
 extraStatus?: string
 online?: boolean
}
export function PlaceInput({ planner, endpoint, picking, onPick, extraAction, extraStatus, online = true }: Props) {
 const { t } = useI18n()
 const origin = endpoint === 'origin'
 const s = planner.state[endpoint], label = origin ? t.app.origin : t.app.destination
 const [highlight,setHighlight] = useState<{index:number;revision:number}|null>(null)
 const [dismissedRevision,setDismissedRevision] = useState<number|null>(null)
 const [googleUnavailable, setGoogleUnavailable] = useState(false)
 const useGoogle = online && googlePlacesEnabled && !googleUnavailable
 const googleId = s.chosen?.id.startsWith(googlePlacePrefix) ? s.chosen.id.slice(googlePlacePrefix.length) : undefined
  const suggestionsLabel = origin ? t.planner.originSuggestions : t.planner.destinationSuggestions
 const showGoogle = useGoogle && (!s.chosen || !!googleId)
 const labelId = `planner-${endpoint}-label`
 const placeholder = origin ? t.planner.originPlaceholder : t.planner.destinationPlaceholder
 const active = highlight?.revision === s.revision ? highlight.index : -1
 const search = useRef(planner.search); search.current = planner.search
 // Reconnecting re-runs the pending search with the text already typed.
 useEffect(()=>{
  if (!online || useGoogle || s.chosen || s.text.trim().length < 3) return
  const timer = setTimeout(()=>void search.current(endpoint),400)
  return ()=>clearTimeout(timer)
 },[endpoint,s.text,s.chosen,s.revision,online,useGoogle])
 const expanded = !!s.places.length && !s.chosen && dismissedRevision!==s.revision
 function select(place: Place) {
  setHighlight(null)
  setDismissedRevision(null)
  planner.choose(endpoint, place)
 }
 return <div className={styles.place} data-endpoint={endpoint}>
  <div className={styles.placeHeader}>
   <label id={labelId} htmlFor={showGoogle ? undefined : `planner-${endpoint}`}>{label}</label>
   {s.chosen && <span className={styles.confirmed}>{t.planner.placeChosen}</span>}
  </div>
  {showGoogle ? <GooglePlaceInput labelId={labelId} placeholder={placeholder} value={s.text}
    suggestionsLabel={suggestionsLabel} selectedId={googleId}
    fallbackLabel={s.chosen ? placeLabel(s.chosen, t) : undefined}
    onEdit={text => planner.edit(endpoint, text)} onChoose={select}
    onUnavailable={() => setGoogleUnavailable(true)} /> : <>
  <input id={`planner-${endpoint}`} role="combobox" aria-autocomplete="list" aria-expanded={expanded} aria-controls={`planner-${endpoint}-list`} aria-activedescendant={expanded && active>=0 && active<s.places.length ? `planner-${endpoint}-option-${active}` : undefined}
   placeholder={placeholder} value={s.chosen ? placeLabel(s.chosen, t) : s.text} maxLength={120} autoComplete="off" onChange={e=>{setHighlight(null);setDismissedRevision(null);planner.edit(endpoint,e.target.value)}}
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
  <ul id={`planner-${endpoint}-list`} role="listbox" aria-label={origin ? t.planner.originSuggestions : t.planner.destinationSuggestions} hidden={!expanded}>{s.places.map((place,i)=><li id={`planner-${endpoint}-option-${i}`} role="option" aria-selected={active===i} key={place.id} onMouseDown={e=>e.preventDefault()} onClick={()=>select(place)}>{place.label}</li>)}</ul>
  <p className={styles.fieldMessage} role="status">{s.status==='loading' ? t.planner.searchingPlaces : s.status==='error' ? s.message : s.status==='ready' && !s.places.length ? t.planner.noPlaces : ''}</p>
  </>}
  {(onPick || extraAction) && <div className={styles.placeActions}>
   {onPick && <Button id={`pick-${endpoint}`} type="button" size="2" variant="ghost" className={styles.secondaryAction}
     aria-pressed={picking === endpoint} aria-label={origin ? t.planner.pickOrigin : t.planner.pickDestination} onClick={() => onPick(endpoint)}>{t.planner.onMap}</Button>}
   {extraAction}
  </div>}
  {extraStatus !== undefined && <p className={styles.fieldMessage} role="status">{extraStatus}</p>}
 </div>
}
