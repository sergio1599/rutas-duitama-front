import { act, fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi, afterEach } from 'vitest'
import { JourneyForm } from './JourneyForm'
import { usePlanner } from './usePlanner'
import examples from '../../docs/contracts/direct-planner-v1/examples.json'
afterEach(()=>vi.unstubAllGlobals())
function Form() { return <JourneyForm planner={usePlanner()} /> }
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
