import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import examples from '../../docs/contracts/direct-planner-v1/examples.json'
import { usePlanner } from './usePlanner'
afterEach(() => vi.unstubAllGlobals())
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
 await act(async()=>respond(new Response(JSON.stringify(examples.direct_responses[0]))))
 expect(result.current.state.status).toBe('idle');expect(result.current.state.destination.chosen?.id).toBe('d')
})
it('cancel and swap prevent late journey restoration', async () => {
 const pending: {signal:AbortSignal;respond:(r:Response)=>void}[]=[]
 vi.stubGlobal('fetch',(_:string,options:RequestInit)=>new Promise<Response>(resolve=>pending.push({signal:options.signal as AbortSignal,respond:resolve})))
 const {result}=renderHook(()=>usePlanner())
 act(()=>{result.current.choose('origin',{id:'o',label:'Origin',point:examples.direct_request.origin});result.current.choose('destination',{id:'d',label:'Destination',point:examples.direct_request.destination})})
 act(()=>{void result.current.plan()});act(()=>result.current.cancel())
 expect(pending[0].signal.aborted).toBe(true)
 await act(async()=>pending[0].respond(new Response(JSON.stringify(examples.direct_responses[0]))))
 act(()=>{void result.current.plan()});act(()=>result.current.swap())
 expect(pending[1].signal.aborted).toBe(true)
 await act(async()=>pending[1].respond(new Response(JSON.stringify(examples.direct_responses[0]))))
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
