import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { directOptions, mixedOptions } from '../test/journeyFixtures'
import { JourneyResults } from './JourneyResults'
import { initialPlannerState } from './state'
import type { Planner } from './usePlanner'

it('communicates operator, uncertainty and three distances without promising access or time', () => {
  const result = directOptions()
  const alternative = result.alternatives[0].journey
  alternative.route_code = 'X1'
  alternative.operator = null
  alternative.boarding.gap_m = 9
  result.search_limited = result.provider_incomplete = true
  const select = vi.fn()
  const planner = { state: { ...initialPlannerState(), status: 'ready', result, selectedId: alternative.id }, select } as unknown as Planner
  render(<JourneyResults planner={planner} />)
  expect(screen.getByRole('status')).toHaveTextContent('1 alternativa disponible')
  expect(screen.getByRole('list', { name: 'Viajes directos' })).toBeVisible()
  expect(screen.queryByRole('list', { name: 'Con transbordo' })).not.toBeInTheDocument()
  const details = screen.getByText('Detalles de abordaje y descenso').closest('details')
  expect(details).not.toHaveAttribute('open')
  expect(details).toHaveTextContent('Abordaje sugerido')
  expect(screen.getByRole('button', { name: 'Ruta X1 · Sin documentar · sentido 1' })).toBeVisible()
  expect(screen.getByRole('region')).toHaveTextContent('no representa una caminata comprobada')
  expect(screen.getByRole('region')).toHaveTextContent('9.0 m')
  expect(screen.getByRole('region')).toHaveTextContent(`Abordaje sugerido: latitud ${alternative.boarding.position.point.lat.toFixed(6)}, longitud ${alternative.boarding.position.point.lon.toFixed(6)}`)
  expect(screen.getByRole('region')).toHaveTextContent(`Descenso sugerido: latitud ${alternative.alighting.position.point.lat.toFixed(6)}, longitud ${alternative.alighting.position.point.lon.toFixed(6)}`)
  expect(screen.getByRole('region')).toHaveTextContent('La búsqueda fue limitada')
  expect(screen.getByRole('region')).toHaveTextContent('no pudo comprobar todas las caminatas')
  expect(screen.getByRole('region')).not.toHaveTextContent(/minutos|más rápida|hora de llegada/i)
  fireEvent.click(screen.getByRole('button', { name: 'Ruta X1 · Sin documentar · sentido 1' }))
  expect(select).toHaveBeenCalledWith('A1-1:0:120')
})

it('groups direct journeys before transfers and preserves the order within each group', () => {
  const { alternatives: [direct, transfer], ...response } = mixedOptions()
  const secondDirect = { ...direct, journey: { ...direct.journey, id: 'fixture-direct-two', route_code: 'B3' } }
  const secondTransfer = { ...transfer, id: 'fixture-transfer-two', second: { ...transfer.second, route_code: 'C3' } }
  const result = { ...response, alternatives: [transfer, secondDirect, secondTransfer, direct] }
  const planner = { state: { ...initialPlannerState(), status: 'ready', result, selectedId: secondTransfer.id }, select: vi.fn() } as unknown as Planner
  render(<JourneyResults planner={planner} />)

  expect(screen.getByRole('status')).toHaveTextContent('4 alternativas disponibles')
  const directList = screen.getByRole('list', { name: 'Viajes directos' })
  const transferList = screen.getByRole('list', { name: 'Con transbordo' })
  expect(screen.getAllByRole('list').slice(0, 2)).toEqual([directList, transferList])
  expect(within(directList).getAllByRole('button').map(button => button.getAttribute('aria-label'))).toEqual([
    'Ruta B3 · Héroes LTDA · sentido 1',
    'Ruta A1 · Trans Tundama S.A. · sentido 1',
  ])
  expect(within(transferList).getAllByRole('button').map(button => button.getAttribute('aria-label'))).toEqual([
    'Ruta A1 · Trans Tundama S.A. · sentido 1 → Ruta A2 · Trans Tundama S.A. · sentido 2',
    'Ruta A1 · Trans Tundama S.A. · sentido 1 → Ruta C3 · Tures SAS · sentido 2',
  ])
})

it('displays a distinct operator accent for each transfer route and uses canonical names in the details', () => {
  const { alternatives: [direct, transfer], ...response } = mixedOptions()
  const crossOperator = {
    ...transfer,
    id: 'cross-operator',
    first: { ...transfer.first, pattern_id: 'B1-1', route_code: 'B1', operator: 'Héroes' },
    second: { ...transfer.second, pattern_id: 'C1-2', route_code: 'C1', operator: 'Tures' },
  }
  const result = { ...response, alternatives: [direct, transfer, crossOperator] }
  const planner = { state: { ...initialPlannerState(), status: 'ready', result, selectedId: crossOperator.id }, select: vi.fn() } as unknown as Planner
  render(<JourneyResults planner={planner} />)

  const directCard = screen.getByRole('button', { name: 'Ruta A1 · Trans Tundama S.A. · sentido 1' })
  const sameOperatorCard = screen.getByRole('button', { name: /Ruta A1.*Ruta A2/ })
  const mixedCard = screen.getByRole('button', { name: 'Ruta B1 · Héroes LTDA · sentido 1 → Ruta C1 · Tures SAS · sentido 2' })

  expect(directCard).toHaveTextContent('Trans Tundama S.A.')
  expect(within(directCard).getByText('A1')).toHaveAttribute('data-operator-family', 'A')
  expect(within(sameOperatorCard).getByText('A1')).toHaveAttribute('data-operator-family', 'A')
  expect(within(sameOperatorCard).getByText('A2')).toHaveAttribute('data-operator-family', 'A')
  expect(mixedCard).toHaveTextContent('Héroes LTDA')
  expect(mixedCard).toHaveTextContent('Tures SAS')
  expect(within(mixedCard).getByText('B1')).toHaveAttribute('data-operator-family', 'B')
  expect(within(mixedCard).getByText('C1')).toHaveAttribute('data-operator-family', 'C')
  expect(mixedCard).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('list', { name: 'Tramos en orden' })).toHaveTextContent('Héroes LTDA · sentido 1')
  expect(screen.getByText('Detalles de abordaje y descenso').closest('details')).toHaveTextContent('Ruta C1 · Tures SAS · sentido 2')
})
