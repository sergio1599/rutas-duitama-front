import { expect, it } from 'vitest'
import { initialPlannerState, plannerReducer } from './state'
it('editing invalidates only the affected confirmed point', () => {
 const s = initialPlannerState(); s.origin.chosen = {id:'a',label:'A',point:{lat:5,lon:-73}}; s.destination.chosen = {id:'b',label:'B',point:{lat:6,lon:-73}}
 const next = plannerReducer(s,{type:'edit',endpoint:'origin',text:'Other'})
 expect(next.origin.chosen).toBeNull(); expect(next.destination.chosen).toEqual(s.destination.chosen)
})
