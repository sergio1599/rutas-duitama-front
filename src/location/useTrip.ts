import { useCallback, useState } from 'react'
import type { Alternative, TransferAlternative } from '../planner/types'
import { advanceProgress, startProgress, type Fix, type TripProgress } from './progress'

type Journey = Alternative | TransferAlternative
type ActiveTrip = { journeyId: string; progress: TripProgress; fix: Fix | null }
export type Trip = { active: boolean; progress: TripProgress | null; start: () => void; finish: () => void }

function begin(journey: Journey, fix: Fix | null): ActiveTrip {
  const progress = startProgress(journey)
  return { journeyId: journey.id, progress: fix ? advanceProgress(progress, journey, fix) : progress, fix }
}

/**
 * The trip in progress for the selected journey. Progress advances once per new fix while active.
 * The trip ends by `finish()`, or by itself when the journey disappears or another one is selected.
 */
export function useTrip(journey: Journey | null, fix: Fix | null): Trip {
  const [trip, setTrip] = useState<ActiveTrip | null>(null)

  // Derived during render (React's "adjust state on prop change"), so a new fix never shows stale progress.
  let current = trip
  if (current && (!journey || journey.id !== current.journeyId)) current = null
  else if (current && journey && fix && fix !== current.fix) {
    current = { ...current, progress: advanceProgress(current.progress, journey, fix), fix }
  }
  if (current !== trip) setTrip(current)

  const start = useCallback(() => { if (journey) setTrip(begin(journey, fix)) }, [journey, fix])
  const finish = useCallback(() => setTrip(null), [])

  return { active: current !== null, progress: current?.progress ?? null, start, finish }
}
