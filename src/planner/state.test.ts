import { expect, it } from 'vitest'
import { mixedOptions } from '../test/journeyFixtures'
import { initialPlannerState, plannerReducer } from './state'
import type { TransferAlternative } from './types'
it('editing invalidates only the affected confirmed point', () => {
 const s = initialPlannerState(); s.origin.chosen = {id:'a',label:'A',point:{lat:5,lon:-73}}; s.destination.chosen = {id:'b',label:'B',point:{lat:6,lon:-73}}
 const next = plannerReducer(s,{type:'edit',endpoint:'origin',text:'Other'})
 expect(next.origin.chosen).toBeNull(); expect(next.destination.chosen).toEqual(s.destination.chosen)
})

it('lists direct journeys first and initially selects the first visible journey', () => {
 const result = mixedOptions()
 const [direct, transfer] = result.alternatives
 const transferOption: TransferAlternative = { ...transfer, second: { ...transfer.second, direction: 2 }, legs: [...transfer.legs] }
 const secondDirect = { ...direct, journey: { ...direct.journey, id: 'direct-2' } }
 const secondTransfer = { ...transferOption, id: 'transfer-2' }
 const loading = plannerReducer(initialPlannerState(), {type:'loading', id:1})
 const ready = plannerReducer(loading, {
  type: 'ready',
  id: 1,
  result: { ...result, outcome: 'ready', alternatives: [transferOption, direct, secondTransfer, secondDirect] },
 })
 expect(ready.status === 'ready' && ready.result.alternatives).toEqual([direct, secondDirect, transferOption, secondTransfer])
 expect(ready.selectedId).toBe(direct.journey.id)
 expect(plannerReducer(ready, {type:'select', id:transfer.id}).selectedId).toBe(transfer.id)
})

it('initially selects the first transfer when there are no direct routes', () => {
 const result = mixedOptions()
 const raw = result.alternatives[1]
 const transfer: TransferAlternative = { ...raw, second: { ...raw.second, direction: 2 }, legs: [...raw.legs] }
 const loading = plannerReducer(initialPlannerState(), {type:'loading', id:1})
 const ready = plannerReducer(loading, {
  type: 'ready',
  id: 1,
  result: { ...result, outcome: 'ready', alternatives: [transfer, { ...transfer, id: 'transfer-2' }] },
 })
 expect(ready.selectedId).toBe(transfer.id)
})
