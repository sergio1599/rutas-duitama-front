import { fireEvent, render, screen } from '@testing-library/react'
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
