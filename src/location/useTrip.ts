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

type Shown = { journey: Journey; progress: TripProgress }

/**
 * What the trip bar shows: the live trip, or for a moment after it ends its last state, so the bar can
 * play its exit. `done()` drops it. Outside `enabled` (another mode) nothing is held.
 */
export function useTripPresence(journey: Journey | null, progress: TripProgress | null, enabled: boolean): {
  shown: Shown | null
  closing: boolean
  done: () => void
} {
  const [held, setHeld] = useState<Shown | null>(null)
  const live = enabled && journey && progress ? { journey, progress } : null
  if (!enabled) {
    if (held) setHeld(null)
  } else if (live && (held?.journey !== live.journey || held.progress !== live.progress)) {
    setHeld(live)
  }
  const done = useCallback(() => setHeld(null), [])
  const shown = live ?? (enabled ? held : null)
  return { shown, closing: shown !== null && live === null, done }
}
