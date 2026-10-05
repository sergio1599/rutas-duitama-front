import { render, screen } from '@testing-library/react'
import { MapContainer } from 'react-leaflet'
import { expect, it } from 'vitest'
import examples from '../../docs/contracts/direct-planner-v1/examples.json'
import type { PlanResult } from '../planner/types'
import { PlannerLayers } from './PlannerLayers'

it('marks pattern positions distinctly even with gaps or coincident chosen points and updates selection', () => {
  const alternative = structuredClone(examples.direct_responses[0]) as PlanResult
  const first = alternative.alternatives[0]
  first.boarding.gap_m = 9
  first.boarding.walking_endpoint.lon += .00008
  const overlay = { origin: first.boarding.position.point, destination: first.alighting.position.point, alternative: first, picking: null }
  const view = render(<MapContainer center={[5.826, -73.034]} zoom={15}><PlannerLayers overlay={overlay} onPick={() => {}} /></MapContainer>)
  expect(screen.getByRole('button', {name: 'Abordaje sugerido'})).toBeInTheDocument()
  expect(screen.getByRole('button', {name: 'Descenso sugerido'})).toBeInTheDocument()
  expect(document.querySelectorAll('.leaflet-marker-icon')).toHaveLength(4)
  expect(document.querySelectorAll('path.planner-leg')).toHaveLength(3)
  const boarding = document.querySelector('.planner-pin-boarding')!
  const previousStyle = boarding.getAttribute('style')
  expect(boarding).not.toHaveClass('planner-pin-alighting')
  const next = structuredClone(first)
  next.id = 'second'
  next.boarding.position.point.lat += .001
  view.rerender(<MapContainer center={[5.826, -73.034]} zoom={15}><PlannerLayers overlay={{...overlay, alternative: next}} onPick={() => {}} /></MapContainer>)
  expect(document.querySelector('.planner-pin-boarding')!.getAttribute('style')).not.toBe(previousStyle)
  view.rerender(<MapContainer center={[5.826, -73.034]} zoom={15}><PlannerLayers overlay={{...overlay, alternative: null}} onPick={() => {}} /></MapContainer>)
  expect(screen.queryByRole('button', {name: 'Abordaje sugerido'})).not.toBeInTheDocument()
  expect(document.querySelectorAll('path.planner-leg')).toHaveLength(0)
})
