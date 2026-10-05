import { act, fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi, afterEach } from 'vitest'
import { JourneyForm } from './JourneyForm'
import { usePlanner } from './usePlanner'
import examples from '../../docs/contracts/direct-planner-v1/examples.json'
afterEach(()=>vi.unstubAllGlobals())
function Form() { return <JourneyForm planner={usePlanner()} /> }
it('explains external processing visibly before the initial search controls', () => {
 render(<Form />)
 const notice = screen.getByRole('note', {name: 'Procesamiento externo'})
 expect(notice).toBeVisible()
 expect(notice).toHaveTextContent('texto de búsqueda')
 expect(notice).toHaveTextContent('puntos necesarios')
 expect(notice).toHaveTextContent('servicios externos de búsqueda de lugares y cálculo de caminatas')
 expect(notice.compareDocumentPosition(screen.getByLabelText('Origen')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})
it('requires explicit confirmation before planning', async () => {
 vi.stubGlobal('fetch', async ()=>new Response(JSON.stringify(examples.places_response)))
 render(<Form />)
 fireEvent.change(screen.getByLabelText('Origen'),{target:{value:'Parque'}})
 fireEvent.click(screen.getByRole('button',{name:'Buscar origen'}))
 fireEvent.click(await screen.findByRole('button',{name:'Confirmar Ejemplo de lugar'}))
 expect(screen.getByText('Lugar confirmado')).toBeInTheDocument()
 expect(screen.getByRole('button',{name:'Buscar viaje directo'})).toBeDisabled()
})
it('ignores a stale geolocation callback after editing the origin', () => {
 let success: PositionCallback | undefined
 vi.stubGlobal('navigator', {geolocation: {getCurrentPosition: (callback: PositionCallback) => {success = callback}}})
 render(<Form />)
 fireEvent.click(screen.getByRole('button', {name: 'Usar mi ubicación como origen'}))
 fireEvent.change(screen.getByLabelText('Origen'), {target: {value: 'Nuevo origen'}})
 act(() => success?.({coords: {latitude: 5.826, longitude: -73.034}} as GeolocationPosition))
 expect(screen.getByLabelText('Origen')).toHaveValue('Nuevo origen')
 expect(screen.queryByText('Lugar confirmado')).not.toBeInTheDocument()
 expect(screen.getByRole('button', {name: 'Buscar viaje directo'})).toBeDisabled()
})
