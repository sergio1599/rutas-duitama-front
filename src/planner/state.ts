import { optionJourney } from './types'
import type { Endpoint, JourneyOptionsResult, Place } from './types'
export type EndpointState = { text: string; chosen: Place|null; places: Place[]; status:'idle'|'loading'|'error'|'ready'; message:string; requestId:number; revision:number }
type Fields = { origin:EndpointState; destination:EndpointState; maxWalk:300|500|800; requestId:number; selectedId:string|null }
export type PlannerState = Fields & ({status:'idle'} | {status:'loading'} | {status:'error'; message:string} | {status:'ready'; result:JourneyOptionsResult})
const empty = (): EndpointState => ({text:'',chosen:null,places:[],status:'idle',message:'',requestId:0,revision:0})
export const initialPlannerState = (): PlannerState => ({status:'idle',origin:empty(),destination:empty(),maxWalk:500,requestId:0,selectedId:null})
export type Action = {type:'label';endpoint:Endpoint;place:Place;label:string}|{type:'edit';endpoint:Endpoint;text:string}|{type:'choose';endpoint:Endpoint;place:Place}|{type:'placesLoading';endpoint:Endpoint;id:number}|{type:'placesReady';endpoint:Endpoint;id:number;places:Place[]}|{type:'placesError';endpoint:Endpoint;id:number;message:string}|{type:'swap'}|{type:'limit';value:300|500|800}|{type:'loading';id:number}|{type:'ready';id:number;result:JourneyOptionsResult}|{type:'error';id:number;message:string}|{type:'cancel'}|{type:'select';id:string}
function idle(s:PlannerState): PlannerState { return {status:'idle',origin:s.origin,destination:s.destination,maxWalk:s.maxWalk,requestId:s.requestId+1,selectedId:null} }
export function plannerReducer(s:PlannerState,a:Action):PlannerState {
 switch(a.type) {
 case 'label': return s[a.endpoint].chosen === a.place ? {...s,[a.endpoint]:{...s[a.endpoint],text:a.label,chosen:{...a.place,label:a.label}}} : s
 case 'edit': return {...idle(s),[a.endpoint]:{...empty(),text:a.text,requestId:s[a.endpoint].requestId+1,revision:s[a.endpoint].revision+1}}
 case 'choose': return {...idle(s),[a.endpoint]:{...empty(),text:a.place.label,chosen:a.place,requestId:s[a.endpoint].requestId+1,revision:s[a.endpoint].revision+1}}
 case 'swap': return {...idle(s),origin:{...s.destination,places:[],status:'idle',requestId:s.origin.requestId+1,revision:s.origin.revision+1},destination:{...s.origin,places:[],status:'idle',requestId:s.destination.requestId+1,revision:s.destination.revision+1}}
 case 'limit': return {...idle(s),maxWalk:a.value}
 case 'cancel': return idle(s)
 case 'placesLoading': return {...s,[a.endpoint]:{...s[a.endpoint],status:'loading',places:[],message:'',requestId:a.id}}
 case 'placesReady': return s[a.endpoint].requestId === a.id ? {...s,[a.endpoint]:{...s[a.endpoint],status:'ready',places:a.places}} : s
 case 'placesError': return s[a.endpoint].requestId === a.id ? {...s,[a.endpoint]:{...s[a.endpoint],status:'error',message:a.message}} : s
 case 'loading': return {...idle(s),status:'loading',requestId:a.id}
 case 'ready': {
  if (s.requestId !== a.id || s.status !== 'loading') return s
  const alternatives = [
   ...a.result.alternatives.filter(option => option.kind === 'direct'),
   ...a.result.alternatives.filter(option => option.kind === 'transfer'),
  ]
  const first = alternatives[0]
  return {...s,status:'ready',result:{...a.result, alternatives},selectedId:first ? optionJourney(first).id : null}
 }
 case 'error': return s.requestId === a.id && s.status === 'loading' ? {...s,status:'error',message:a.message} : s
 case 'select': return s.status === 'ready' && s.result.alternatives.some(v=>optionJourney(v).id===a.id) ? {...s,selectedId:a.id} : s
 }
}
