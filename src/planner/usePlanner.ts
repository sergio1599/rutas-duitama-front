import { useEffect, useReducer, useRef } from 'react'
import { planJourneyOptions, reversePlace, searchPlaces } from './client'
import { initialPlannerState, plannerReducer } from './state'
import { messages } from '../i18n'
import { googlePlacePrefix } from './googlePlaces'
import type { Endpoint, Place } from './types'
export function usePlanner() {
 const [state,dispatch] = useReducer(plannerReducer,undefined,initialPlannerState)
 const current = useRef(state); current.current = state
 const serial = useRef(0)
 const requests = useRef<Partial<Record<Endpoint|'journey',AbortController>>>({})
 const abort = (key:Endpoint|'journey') => { requests.current[key]?.abort(); delete requests.current[key] }
 useEffect(()=>()=>{ Object.values(requests.current).forEach(c=>c?.abort()) },[])
 const cancel = () => {abort('journey');dispatch({type:'cancel'})}
 // Offline map/location picks wait for the connection before asking for a descriptive label.
 const pendingLabels = useRef<Partial<Record<Endpoint,Place>>>({})
 const lookupLabel = (endpoint:Endpoint,place:Place) => {
  if (!navigator.onLine) { pendingLabels.current[endpoint] = place; return }
  delete pendingLabels.current[endpoint]
  const controller = new AbortController(); requests.current[endpoint] = controller
  void reversePlace(place.point,controller.signal).then(result=>{
   if (!controller.signal.aborted && result.label) dispatch({type:'label',endpoint,place,label:result.label})
  }).catch(()=>{ /* A descriptive label is optional; keep the selected point. */ })
 }
 const lookup = useRef(lookupLabel); lookup.current = lookupLabel
 useEffect(()=>{
  const onOnline = () => {
   for (const [endpoint,place] of Object.entries(pendingLabels.current) as [Endpoint,Place][]) {
    delete pendingLabels.current[endpoint]
    if (current.current[endpoint].chosen === place) lookup.current(endpoint,place)
   }
  }
  window.addEventListener('online',onOnline)
  return ()=>window.removeEventListener('online',onOnline)
 },[])
 const choose = (endpoint:Endpoint,place:Place) => {
  abort(endpoint);abort('journey');delete pendingLabels.current[endpoint];dispatch({type:'choose',endpoint,place})
  if (place.id !== 'current-location' && !place.id.startsWith('map-') && !place.id.startsWith(googlePlacePrefix)) return
  lookupLabel(endpoint,place)
 }
 const edit = (endpoint:Endpoint,text:string) => {abort(endpoint);abort('journey');delete pendingLabels.current[endpoint];dispatch({type:'edit',endpoint,text})}
 const search = async (endpoint:Endpoint) => {
  abort(endpoint); const controller = new AbortController(), id = ++serial.current; requests.current[endpoint] = controller
  dispatch({type:'placesLoading',endpoint,id})
  try { const result = await searchPlaces(current.current[endpoint].text,controller.signal); if (!controller.signal.aborted) dispatch({type:'placesReady',endpoint,id,places:result.places}) }
  catch(e) { if (!controller.signal.aborted) dispatch({type:'placesError',endpoint,id,message:e instanceof Error ? e.message : messages().planner.placeSearchFailed}) }
 }
 const plan = async () => {
  const s = current.current; if (!s.origin.chosen || !s.destination.chosen) return
  abort('journey');const controller = new AbortController(), id = ++serial.current; requests.current.journey = controller
  dispatch({type:'loading',id})
  try { const result = await planJourneyOptions({origin:s.origin.chosen.point,destination:s.destination.chosen.point,max_walk_m:800},controller.signal); if (!controller.signal.aborted) dispatch({type:'ready',id,result}) }
  catch(e) { if (!controller.signal.aborted) dispatch({type:'error',id,message:e instanceof Error ? e.message : messages().planner.planFailed}) }
 }
 return {state,edit,choose,search,plan,cancel,swap:()=>{abort('origin');abort('destination');abort('journey');pendingLabels.current={};dispatch({type:'swap'})},select:(id:string)=>dispatch({type:'select',id})}
}
export type Planner = ReturnType<typeof usePlanner>
