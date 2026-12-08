import { useEffect, useReducer, useRef } from 'react'
import { planJourneyOptions, reversePlace, searchPlaces } from './client'
import { initialPlannerState, plannerReducer } from './state'
import type { Endpoint, Place } from './types'
export function usePlanner() {
 const [state,dispatch] = useReducer(plannerReducer,undefined,initialPlannerState)
 const current = useRef(state); current.current = state
 const serial = useRef(0)
 const requests = useRef<Partial<Record<Endpoint|'journey',AbortController>>>({})
 const abort = (key:Endpoint|'journey') => { requests.current[key]?.abort(); delete requests.current[key] }
 useEffect(()=>()=>{ Object.values(requests.current).forEach(c=>c?.abort()) },[])
 const cancel = () => {abort('journey');dispatch({type:'cancel'})}
 const edit = (endpoint:Endpoint,text:string) => {abort(endpoint);abort('journey');dispatch({type:'edit',endpoint,text})}
 const choose = (endpoint:Endpoint,place:Place) => {
  abort(endpoint);abort('journey');dispatch({type:'choose',endpoint,place})
  if (place.id !== 'current-location' && !place.id.startsWith('map-')) return
  const controller = new AbortController(); requests.current[endpoint] = controller
  void reversePlace(place.point,controller.signal).then(result=>{
   if (!controller.signal.aborted && result.label) dispatch({type:'label',endpoint,place,label:`Cerca de ${result.label} (aprox.)`})
  }).catch(()=>{ /* A descriptive label is optional; keep the selected point. */ })
 }
 const search = async (endpoint:Endpoint) => {
  abort(endpoint); const controller = new AbortController(), id = ++serial.current; requests.current[endpoint] = controller
  dispatch({type:'placesLoading',endpoint,id})
  try { const result = await searchPlaces(current.current[endpoint].text,controller.signal); if (!controller.signal.aborted) dispatch({type:'placesReady',endpoint,id,places:result.places}) }
  catch(e) { if (!controller.signal.aborted) dispatch({type:'placesError',endpoint,id,message:e instanceof Error ? e.message : 'No se pudo buscar el lugar.'}) }
 }
 const plan = async () => {
  const s = current.current; if (!s.origin.chosen || !s.destination.chosen) return
  abort('journey');const controller = new AbortController(), id = ++serial.current; requests.current.journey = controller
  dispatch({type:'loading',id})
  try { const result = await planJourneyOptions({origin:s.origin.chosen.point,destination:s.destination.chosen.point,max_walk_m:s.maxWalk},controller.signal); if (!controller.signal.aborted) dispatch({type:'ready',id,result}) }
  catch(e) { if (!controller.signal.aborted) dispatch({type:'error',id,message:e instanceof Error ? e.message : 'No se pudo planear el viaje.'}) }
 }
 return {state,edit,choose,search,plan,cancel,swap:()=>{abort('origin');abort('destination');abort('journey');dispatch({type:'swap'})},setMaxWalk:(value:300|500|800)=>{abort('journey');dispatch({type:'limit',value})},select:(id:string)=>dispatch({type:'select',id})}
}
export type Planner = ReturnType<typeof usePlanner>
