import { act, fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi, afterEach } from 'vitest'
import { JourneyForm } from './JourneyForm'
import { usePlanner } from './usePlanner'
import examples from '../../docs/contracts/direct-planner-v1/examples.json'
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers()})
function Form() { return <JourneyForm planner={usePlanner()} /> }
it('makes the external-processing notice available in a disclosure', () => {
 render(<Form />)
 const disclosure = screen.getByText('Cómo usamos tu búsqueda').closest('details')!
 expect(disclosure).not.toHaveAttribute('open')
 disclosure.open = true
 const notice = screen.getByRole('note', {name: 'Procesamiento externo'})
 expect(notice).toBeVisible()
 expect(notice).toHaveTextContent('tres caracteres')
 expect(notice).toHaveTextContent('texto a servicios externos')
 expect(notice).toHaveTextContent('puntos elegidos')
})
it('chooses clicked suggestions and waits for Buscar viajes before requesting options', async () => {
 const fetch = vi.fn(async (url:string)=>new Response(JSON.stringify(
  url.endsWith('/journeys/options') ? {schema_version:1,outcome:'no_journey',alternatives:[],operational_validity:'unverified'} : examples.places_response,
 )))
 vi.stubGlobal('fetch', fetch)
 render(<Form />)
 const search = screen.getByRole('button',{name:'Buscar viajes'})
 for (const label of ['Origen','Destino']) {
  fireEvent.change(screen.getByRole('combobox',{name:label}),{target:{value:'Parque'}})
  fireEvent.click(await screen.findByRole('option',{name:'Ejemplo de lugar'}))
 }
 expect(search).toBeEnabled()
 expect(fetch.mock.calls.some(([url])=>url.endsWith('/journeys/options'))).toBe(false)
 await act(async()=>fireEvent.click(search))
 expect(fetch.mock.calls.filter(([url])=>url.endsWith('/journeys/options'))).toHaveLength(1)
})
it('debounces suggestions at three characters and chooses a highlighted suggestion with Enter', async () => {
 vi.useFakeTimers()
 const fetch = vi.fn(async ()=>new Response(JSON.stringify(examples.places_response)))
 vi.stubGlobal('fetch',fetch)
 render(<Form />)
 const input = screen.getByRole('combobox',{name:'Destino'})
 fireEvent.change(input,{target:{value:'Pa'}})
 await act(async()=>vi.advanceTimersByTime(500))
 expect(fetch).not.toHaveBeenCalled()
 fireEvent.change(input,{target:{value:'Par'}})
 await act(async()=>vi.advanceTimersByTime(399))
 expect(fetch).not.toHaveBeenCalled()
 await act(async()=>vi.advanceTimersByTime(1))
 expect(screen.getByRole('option',{name:'Ejemplo de lugar'})).toBeVisible()
 fireEvent.keyDown(input,{key:'ArrowDown'})
 expect(input).toHaveAttribute('aria-activedescendant','planner-destination-option-0')
 fireEvent.keyDown(input,{key:'Enter'})
 expect(screen.getByRole('button',{name:'Buscar viajes'})).toBeDisabled()
 expect(input).toHaveValue('Ejemplo de lugar')
 expect(input).toHaveAttribute('aria-expanded','false')
 expect(screen.getByText('Lugar elegido')).toBeVisible()
})
it('ignores a stale geolocation callback after editing the origin', () => {
 let success: PositionCallback | undefined
 vi.stubGlobal('navigator', {geolocation: {getCurrentPosition: (callback: PositionCallback) => {success = callback}}})
 render(<Form />)
 fireEvent.click(screen.getByRole('button', {name: 'Usar mi ubicación como origen'}))
 fireEvent.change(screen.getByLabelText('Origen'), {target: {value: 'Nuevo origen'}})
 act(() => success?.({coords: {latitude: 5.826, longitude: -73.034}} as GeolocationPosition))
 expect(screen.getByLabelText('Origen')).toHaveValue('Nuevo origen')
 expect(screen.queryByText('Lugar elegido')).not.toBeInTheDocument()
 expect(screen.getByRole('button', {name: 'Buscar viajes'})).toBeDisabled()
})
it('restarts debounce on swap even when both endpoint texts are identical', async () => {
 vi.useFakeTimers()
 const fetch=vi.fn(async()=>new Response(JSON.stringify(examples.places_response)))
 vi.stubGlobal('fetch',fetch)
 render(<Form />)
 for(const label of ['Origen','Destino']) fireEvent.change(screen.getByLabelText(label),{target:{value:'Parque'}})
 await act(async()=>vi.advanceTimersByTime(200))
 fireEvent.click(screen.getByRole('button',{name:'Intercambiar origen y destino'}))
 await act(async()=>vi.advanceTimersByTime(200))
 expect(fetch).not.toHaveBeenCalled()
 await act(async()=>vi.advanceTimersByTime(200))
 expect(screen.getAllByRole('option',{name:'Ejemplo de lugar'})).toHaveLength(2)
})
it('does not select a stale keyboard index after swapping to a shorter suggestion list', async () => {
 const queries:string[]=[]
 vi.stubGlobal('fetch',async(_:string,options:RequestInit)=>{
  const query=JSON.parse(options.body as string).query
  queries.push(query)
  return new Response(JSON.stringify({schema_version:1,places:Array.from({length:query==='Muchos' ? 5 : 1},(_,i)=>({id:String(i),label:`${query} ${i}`,point:examples.direct_request.origin}))}))
 })
 render(<Form />)
 const origin=screen.getByLabelText('Origen')
 fireEvent.change(origin,{target:{value:'Muchos'}})
 await screen.findByRole('option',{name:'Muchos 4'})
 for(let i=0;i<5;i++) fireEvent.keyDown(origin,{key:'ArrowDown'})
 fireEvent.change(screen.getByLabelText('Destino'),{target:{value:'Uno'}})
 await screen.findByRole('option',{name:'Uno 0'})
 fireEvent.click(screen.getByRole('button',{name:'Intercambiar origen y destino'}))
 await screen.findByRole('option',{name:'Uno 0'})
 fireEvent.keyDown(origin,{key:'Enter'})
 expect(origin).toHaveValue('Uno')
 expect(screen.queryByText('Lugar elegido')).not.toBeInTheDocument()
 const count=queries.length
 await act(async()=>new Promise(resolve=>setTimeout(resolve,450)))
 expect(queries).toHaveLength(count)
})
it('reopens escaped suggestions with ArrowDown or focus without another search', async () => {
 vi.useFakeTimers()
 const fetch=vi.fn(async()=>new Response(JSON.stringify(examples.places_response)))
 vi.stubGlobal('fetch',fetch)
 render(<Form />)
 const input=screen.getByRole('combobox',{name:'Origen'})
 fireEvent.change(input,{target:{value:'Parque'}})
 await act(async()=>vi.advanceTimersByTime(400))
 fireEvent.keyDown(input,{key:'Escape'})
 expect(input).toHaveAttribute('aria-expanded','false')
 fireEvent.keyDown(input,{key:'ArrowDown'})
 expect(screen.getByRole('option',{name:'Ejemplo de lugar'})).toBeVisible()
 expect(input).toHaveAttribute('aria-activedescendant','planner-origin-option-0')
 fireEvent.keyDown(input,{key:'Escape'})
 fireEvent.blur(input);fireEvent.focus(input)
 expect(screen.getByRole('option',{name:'Ejemplo de lugar'})).toBeVisible()
 await act(async()=>vi.advanceTimersByTime(500))
 expect(fetch).toHaveBeenCalledTimes(1)
})
it('dismissal does not hide new suggestions after a swap revision', async () => {
 vi.useFakeTimers()
 vi.stubGlobal('fetch',async()=>new Response(JSON.stringify(examples.places_response)))
 render(<Form />)
 for(const label of ['Origen','Destino'])fireEvent.change(screen.getByLabelText(label),{target:{value:'Parque'}})
 await act(async()=>vi.advanceTimersByTime(400))
 fireEvent.keyDown(screen.getByLabelText('Origen'),{key:'Escape'})
 fireEvent.click(screen.getByRole('button',{name:'Intercambiar origen y destino'}))
 await act(async()=>vi.advanceTimersByTime(400))
 expect(screen.getAllByRole('option',{name:'Ejemplo de lugar'})).toHaveLength(2)
})

it('keeps the origin editable when the device is outside Duitama coverage', () => {
  vi.stubGlobal('navigator', { geolocation: {
    getCurrentPosition: (success: PositionCallback) => {
      success({ coords: { latitude: 4.71, longitude: -74.07 } } as GeolocationPosition)
    },
  } })
  render(<Form />)
  fireEvent.click(screen.getByRole('button', { name: 'Usar mi ubicación como origen' }))
  expect(screen.getByText(/fuera de la cobertura de Duitama/)).toBeVisible()
  expect(screen.getByLabelText('Origen')).toHaveValue('')
})

it('sets the device position as origin even if the destination was edited while waiting', () => {
  let success: PositionCallback | undefined
  vi.stubGlobal('navigator', { geolocation: {
    getCurrentPosition: (callback: PositionCallback) => { success = callback },
  } })
  render(<Form />)
  fireEvent.click(screen.getByRole('button', { name: 'Usar mi ubicación como origen' }))
  fireEvent.change(screen.getByLabelText('Destino'), { target: { value: 'Terminal' } })
  act(() => success?.({ coords: { latitude: 5.826, longitude: -73.034 } } as GeolocationPosition))
  expect(screen.getByLabelText('Origen')).toHaveValue('Mi ubicación')
  expect(screen.getByLabelText('Destino')).toHaveValue('Terminal')
  expect(screen.getByText('Ubicación elegida como origen.')).toBeVisible()
})

it.each([
  [1, /bloqueó el acceso a tu ubicación/],
  [3, /tardando demasiado/],
])('shows a specific message for geolocation error %s and allows retry', (code, expected) => {
  vi.stubGlobal('navigator', { geolocation: {
    getCurrentPosition: (_: PositionCallback, error: PositionErrorCallback) => {
      error({ code, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3, message: '' })
    },
  } })
  render(<Form />)
  const locate = screen.getByRole('button', { name: 'Usar mi ubicación como origen' })
  fireEvent.click(locate)
  expect(screen.getByText(expected)).toBeVisible()
  expect(locate).toBeEnabled()
})
function OfflineAwareForm({ online }: { online: boolean }) { return <JourneyForm planner={usePlanner()} online={online} /> }
it('keeps fields editable offline without dispatching searches, then searches on reconnect without retyping', async () => {
 vi.useFakeTimers()
 const fetch = vi.fn(async ()=>new Response(JSON.stringify(examples.places_response)))
 vi.stubGlobal('fetch',fetch)
 const { rerender } = render(<OfflineAwareForm online={false} />)
 const input = screen.getByRole('combobox',{name:'Destino'})
 fireEvent.change(input,{target:{value:'Parque'}})
 expect(input).toBeEnabled()
 expect(input).toHaveValue('Parque')
 await act(async()=>vi.advanceTimersByTime(1000))
 expect(fetch).not.toHaveBeenCalled()
 const search = screen.getByRole('button',{name:'Buscar viajes'})
 expect(search).toBeDisabled()
 expect(search).toHaveAccessibleDescription(/requiere conexión/)
 rerender(<OfflineAwareForm online />)
 await act(async()=>vi.advanceTimersByTime(400))
 expect(fetch).toHaveBeenCalledTimes(1)
 expect(input).toHaveValue('Parque')
 expect(screen.queryByText(/requiere conexión/)).toBeNull()
})
it('does not request trips offline even with both places chosen', async () => {
 const fetch = vi.fn<(url:string)=>Promise<Response>>(async ()=>new Response(JSON.stringify(examples.places_response)))
 vi.stubGlobal('fetch', fetch)
 const { rerender } = render(<OfflineAwareForm online />)
 for (const label of ['Origen','Destino']) {
  fireEvent.change(screen.getByRole('combobox',{name:label}),{target:{value:'Parque'}})
  fireEvent.click(await screen.findByRole('option',{name:'Ejemplo de lugar'}))
 }
 rerender(<OfflineAwareForm online={false} />)
 const search = screen.getByRole('button',{name:'Buscar viajes'})
 expect(search).toBeDisabled()
 fireEvent.click(search)
 expect(fetch.mock.calls.some(([url])=>url.endsWith('/journeys/options'))).toBe(false)
 rerender(<OfflineAwareForm online />)
 expect(search).toBeEnabled()
 expect(screen.getByRole('combobox',{name:'Origen'})).toHaveValue('Ejemplo de lugar')
})
