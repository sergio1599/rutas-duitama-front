import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import examples from '../../docs/contracts/direct-planner-v1/examples.json'
import { JourneyResults } from './JourneyResults'
import { initialPlannerState } from './state'
import type { PlanResult } from './types'
import type { Planner } from './usePlanner'

it('communicates operator, uncertainty and three distances without promising access or time', () => {
  const result = structuredClone(examples.direct_responses[0]) as PlanResult
  result.alternatives[0].operator = null
  result.alternatives[0].boarding.gap_m = 9
  result.search_limited = result.provider_incomplete = true
  const select = vi.fn()
  const planner = { state: { ...initialPlannerState(), status: 'ready', result, selectedId: result.alternatives[0].id }, select } as unknown as Planner
  render(<JourneyResults planner={planner} />)
  const details = screen.getByText('Detalles de abordaje y descenso').closest('details')
  expect(details).not.toHaveAttribute('open')
  expect(details).toHaveTextContent('Abordaje sugerido')
  expect(screen.getByRole('button', { name: 'Ruta A1 · Sin documentar · sentido 1' })).toBeVisible()
  expect(screen.getByRole('region')).toHaveTextContent('no representa una caminata comprobada')
  expect(screen.getByRole('region')).toHaveTextContent('9.0 m')
  const alternative = result.alternatives[0]
  expect(screen.getByRole('region')).toHaveTextContent(`Abordaje sugerido: latitud ${alternative.boarding.position.point.lat.toFixed(6)}, longitud ${alternative.boarding.position.point.lon.toFixed(6)}`)
  expect(screen.getByRole('region')).toHaveTextContent(`Descenso sugerido: latitud ${alternative.alighting.position.point.lat.toFixed(6)}, longitud ${alternative.alighting.position.point.lon.toFixed(6)}`)
  expect(screen.getByRole('region')).toHaveTextContent('La búsqueda fue limitada')
  expect(screen.getByRole('region')).toHaveTextContent('no pudo comprobar todas las caminatas')
  expect(screen.getByRole('region')).not.toHaveTextContent(/minutos|más rápida|hora de llegada/i)
  fireEvent.click(screen.getByRole('button', { name: 'Ruta A1 · Sin documentar · sentido 1' }))
  expect(select).toHaveBeenCalledWith('A1-1:0:120')
})
