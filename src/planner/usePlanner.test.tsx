import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import examples from '../../docs/contracts/direct-planner-v1/examples.json'
import { directOptions } from '../test/journeyFixtures'
import { usePlanner } from './usePlanner'
import { placeLabel } from './placeLabel'
import { en } from '../i18n/messages/en'
import { es } from '../i18n/messages/es'
const options = directOptions()
afterEach(() => vi.unstubAllGlobals())
it.each(['map-origin', 'current-location', 'google-place:origin'])('labels %s approximately while preserving its chosen coordinates', async (id) => {
 vi.stubGlobal('fetch',async()=>new Response(JSON.stringify({schema_version:1,label:'Calle ejemplo',approximate:true})))
 const {result}=renderHook(()=>usePlanner())
 act(()=>result.current.choose('origin',{id,label:'Punto seleccionado',point:examples.direct_request.origin}))
 await waitFor(()=>expect(result.current.state.origin.chosen?.nearbyLabel).toBe('Calle ejemplo'))
 const point = result.current.state.origin.chosen!
 expect(point.point).toEqual(examples.direct_request.origin)
 expect(placeLabel(point, es)).toBe('Cerca de Calle ejemplo (aprox.)')
 expect(placeLabel(point, en)).toBe('Near Calle ejemplo (approx.)')
})
it('reverse failure keeps map selection usable and late reverse never overwrites edited text', async () => {
 let respond!:(r:Response)=>void
 vi.stubGlobal('fetch',()=>new Promise<Response>(resolve=>{respond=resolve}))
 const {result}=renderHook(()=>usePlanner())
 act(()=>result.current.choose('origin',{id:'map-origin',label:'Punto seleccionado',point:examples.direct_request.origin}))
 act(()=>result.current.edit('origin','Otra calle'))
 await act(async()=>respond(new Response(JSON.stringify({schema_version:1,label:'Viejo',approximate:true}))))
 expect(result.current.state.origin.text).toBe('Otra calle')
 expect(result.current.state.origin.chosen).toBeNull()
})
it('reverse outage leaves original map coordinates confirmed and planning enabled', async () => {
 vi.stubGlobal('fetch',async()=>new Response('{}',{status:503}))
 const {result}=renderHook(()=>usePlanner())
 await act(async()=>result.current.choose('origin',{id:'map-origin',label:'Punto seleccionado',point:examples.direct_request.origin}))
 expect(result.current.state.origin.chosen).toEqual({id:'map-origin',label:'Punto seleccionado',point:examples.direct_request.origin})
 expect(result.current.state.status).toBe('idle')
})
it('swap aborts both reverse labels and preserves swapped original points', async () => {
 const pending:{signal:AbortSignal;respond:(r:Response)=>void}[]=[]
 vi.stubGlobal('fetch',(_:string,options:RequestInit)=>new Promise<Response>(respond=>pending.push({signal:options.signal as AbortSignal,respond})))
 const {result}=renderHook(()=>usePlanner())
 act(()=>{result.current.choose('origin',{id:'map-origin',label:'Punto seleccionado',point:examples.direct_request.origin});result.current.choose('destination',{id:'map-destination',label:'Punto seleccionado',point:examples.direct_request.destination})})
 act(()=>result.current.swap())
 expect(pending.every(p=>p.signal.aborted)).toBe(true)
 await act(async()=>pending.forEach(p=>p.respond(new Response(JSON.stringify({schema_version:1,label:'Viejo',approximate:true})))))
 expect(result.current.state.origin.chosen?.point).toEqual(examples.direct_request.destination)
 expect(result.current.state.destination.chosen?.point).toEqual(examples.direct_request.origin)
 expect(result.current.state.origin.text).toBe('Punto seleccionado')
})
it('a late optional label preserves the completed journey and selected alternative', async () => {
 let respond!:(r:Response)=>void
 vi.stubGlobal('fetch',(url:string)=>url.endsWith('/places/reverse') ? new Promise<Response>(resolve=>{respond=resolve}) : Promise.resolve(new Response(JSON.stringify(options), { status: url.endsWith('/journeys/options') ? 200 : 404 })))
 const {result}=renderHook(()=>usePlanner())
 act(()=>{result.current.choose('origin',{id:'map-origin',label:'Punto seleccionado',point:examples.direct_request.origin});result.current.choose('destination',{id:'d',label:'Destino',point:examples.direct_request.destination})})
 await act(async()=>result.current.plan())
 const journey=result.current.state
 await act(async()=>respond(new Response(JSON.stringify({schema_version:1,label:'Calle ejemplo',approximate:true}))))
 expect(result.current.state.status).toBe('ready')
 expect(result.current.state.selectedId).toBe(journey.selectedId)
 expect(result.current.state.status==='ready' && result.current.state.result).toEqual(options)
 expect(result.current.state.origin.chosen?.point).toEqual(examples.direct_request.origin)
})
it('unmount aborts a pending suggestion and optional reverse lookup', () => {
 const signals:AbortSignal[]=[]
 vi.stubGlobal('fetch',(_:string,options:RequestInit)=>{signals.push(options.signal as AbortSignal);return new Promise(()=>{})})
 const {result,unmount}=renderHook(()=>usePlanner())
 act(()=>result.current.edit('destination','Centro'))
 act(()=>{void result.current.search('destination');result.current.choose('origin',{id:'map-origin',label:'Punto seleccionado',point:examples.direct_request.origin})})
 unmount()
 expect(signals).toHaveLength(2)
 expect(signals.every(signal=>signal.aborted)).toBe(true)
})
it('A to B to A never restores a stale text response', async () => {
 let respond!: (r: Response) => void; let signal: AbortSignal | undefined
 vi.stubGlobal('fetch', (_: string, options: RequestInit) => { signal = options.signal as AbortSignal; return new Promise<Response>(resolve => {respond = resolve}) })
 const {result} = renderHook(() => usePlanner())
 act(() => result.current.edit('origin','Parque'))
 act(() => { void result.current.search('origin') })
 act(() => result.current.edit('origin','Centro'))
 act(() => result.current.edit('origin','Parque'))
 expect(signal?.aborted).toBe(true)
 await act(async () => respond(new Response(JSON.stringify(examples.places_response))))
 await waitFor(() => expect(result.current.state.origin.places).toEqual([]))
})
it('cancels a journey when the same origin is edited away and restored', async () => {
 let respond!: (r:Response)=>void; let signal:AbortSignal|undefined
 vi.stubGlobal('fetch',(_:string,options:RequestInit)=>{signal=options.signal as AbortSignal;return new Promise<Response>(resolve=>{respond=resolve})})
 const {result}=renderHook(()=>usePlanner())
 act(()=>{result.current.choose('origin',{id:'o',label:'Origin',point:examples.direct_request.origin});result.current.choose('destination',{id:'d',label:'Destination',point:examples.direct_request.destination})})
 act(()=>{void result.current.plan()})
 act(()=>result.current.edit('origin','Other'))
 act(()=>result.current.choose('origin',{id:'o',label:'Origin',point:examples.direct_request.origin}))
 expect(signal?.aborted).toBe(true)
 await act(async()=>respond(new Response(JSON.stringify(options))))
 expect(result.current.state.status).toBe('idle');expect(result.current.state.destination.chosen?.id).toBe('d')
})
it('cancel and swap prevent late journey restoration', async () => {
 const pending: {signal:AbortSignal;respond:(r:Response)=>void}[]=[]
 vi.stubGlobal('fetch',(_:string,options:RequestInit)=>new Promise<Response>(resolve=>pending.push({signal:options.signal as AbortSignal,respond:resolve})))
 const {result}=renderHook(()=>usePlanner())
 act(()=>{result.current.choose('origin',{id:'o',label:'Origin',point:examples.direct_request.origin});result.current.choose('destination',{id:'d',label:'Destination',point:examples.direct_request.destination})})
 act(()=>{void result.current.plan()});act(()=>result.current.cancel())
 expect(pending[0].signal.aborted).toBe(true)
 await act(async()=>pending[0].respond(new Response(JSON.stringify(options))))
 act(()=>{void result.current.plan()});act(()=>result.current.swap())
 expect(pending[1].signal.aborted).toBe(true)
 await act(async()=>pending[1].respond(new Response(JSON.stringify(options))))
 expect(result.current.state.status).toBe('idle');expect(result.current.state.origin.chosen?.id).toBe('d')
})
it('editing origin preserves an independent destination search and confirmed origin remains absent', async () => {
 const pending: {signal:AbortSignal;respond:(r:Response)=>void}[]=[]
 vi.stubGlobal('fetch',(_:string,options:RequestInit)=>new Promise<Response>(resolve=>pending.push({signal:options.signal as AbortSignal,respond:resolve})))
 const {result}=renderHook(()=>usePlanner())
 act(()=>{result.current.edit('origin','Parque');result.current.edit('destination','Centro')})
 act(()=>{void result.current.search('origin');void result.current.search('destination')})
 act(()=>result.current.edit('origin','Nuevo'))
 expect(pending[0].signal.aborted).toBe(true);expect(pending[1].signal.aborted).toBe(false)
 await act(async()=>{pending[0].respond(new Response(JSON.stringify(examples.places_response)));pending[1].respond(new Response(JSON.stringify(examples.places_response)))})
 expect(result.current.state.origin.places).toEqual([]);expect(result.current.state.destination.places).toHaveLength(1)
})
it('skips the reverse label offline and fetches it once the connection returns', async () => {
 const fetch = vi.fn(async()=>new Response(JSON.stringify({schema_version:1,label:'Calle ejemplo',approximate:true})))
 vi.stubGlobal('fetch',fetch)
 const onLine = vi.spyOn(navigator,'onLine','get').mockReturnValue(false)
 try {
  const {result}=renderHook(()=>usePlanner())
  act(()=>result.current.choose('origin',{id:'map-origin',label:'Punto seleccionado',point:examples.direct_request.origin}))
  await act(async()=>{})
  expect(fetch).not.toHaveBeenCalled()
  expect(result.current.state.origin.text).toBe('Punto seleccionado')
  onLine.mockReturnValue(true)
  await act(async()=>{window.dispatchEvent(new Event('online'))})
  await waitFor(()=>expect(result.current.state.origin.chosen?.nearbyLabel).toBe('Calle ejemplo'))
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(result.current.state.origin.chosen?.point).toEqual(examples.direct_request.origin)
 } finally { onLine.mockRestore() }
})
it('drops a pending offline reverse label when the place changes before reconnecting', async () => {
 const fetch = vi.fn(async()=>new Response(JSON.stringify({schema_version:1,label:'Viejo',approximate:true})))
 vi.stubGlobal('fetch',fetch)
 const onLine = vi.spyOn(navigator,'onLine','get').mockReturnValue(false)
 try {
  const {result}=renderHook(()=>usePlanner())
  act(()=>result.current.choose('origin',{id:'map-origin',label:'Punto seleccionado',point:examples.direct_request.origin}))
  act(()=>result.current.edit('origin','Otra calle'))
  onLine.mockReturnValue(true)
  await act(async()=>{window.dispatchEvent(new Event('online'))})
  expect(fetch).not.toHaveBeenCalled()
  expect(result.current.state.origin.text).toBe('Otra calle')
 } finally { onLine.mockRestore() }
})
