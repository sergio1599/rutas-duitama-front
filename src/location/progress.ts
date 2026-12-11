import type { Alternative, Leg, Point, TransferAlternative } from '../planner/types'
import { distanceM, lineLengthM, projectOnLine, type LonLat } from './geometry'

export const thresholds = {
  arriveM: 30,
  nextLegM: 40,
  nextLegMarginM: 15,
  offRouteM: 75,
  poorAccuracyM: 100,
  prepareM: 150,
  boardedM: 60,
  backtrackM: 50,
  windowM: 400,
  /** Floating-point slack: this close to the end of a bus leg, the rider has reached the stop. */
  reachedM: 1,
  staleFixMs: 60_000,
} as const

export type Fix = { lat: number; lon: number; accuracy: number; timestamp: number }
export type TripStatus = 'no_location' | 'tracking' | 'waiting' | 'off_route' | 'weak_signal' | 'arrived'
/**
 * The bus leg the rider just left (the engine moves on 30 m before its end), until they reach its end.
 * `remainingM` is what is left along that bus leg; `distanceM` the straight distance to its end.
 */
export type Alighting = { legIndex: number; remainingM: number; distanceM: number }
export type TripProgress = {
  legIndex: number
  alongM: number
  legLengthM: number
  remainingM: number
  offsetM: number
  straightM: number | null
  status: TripStatus
  lastFixAt: number | null
  located: boolean
  alighted: Alighting | null
}

type Journey = Alternative | TransferAlternative
type Target = { label: 'A' | 'B' | '1' | '2' | 'destination'; kind: 'board' | 'alight' | 'destination' }

const directTargets: Target[] = [
  { label: 'A', kind: 'board' },
  { label: 'B', kind: 'alight' },
  { label: 'destination', kind: 'destination' },
]
const transferTargets: Target[] = [
  { label: 'A', kind: 'board' },
  { label: '1', kind: 'alight' },
  { label: '2', kind: 'board' },
  { label: 'B', kind: 'alight' },
  { label: 'destination', kind: 'destination' },
]

export function legTarget(journey: Journey, legIndex: number): Target {
  const targets = journey.legs.length === 5 ? transferTargets : directTargets
  return targets[Math.min(Math.max(legIndex, 0), targets.length - 1)]
}

/** Metres along a bus leg after which the rider counts as on board (half of a very short leg). */
export function boardingM(legLengthM: number): number {
  return Math.min(thresholds.boardedM, legLengthM / 2)
}

/** The bus leg the rider should get off now («Bájate aquí»): left by the engine, its end still under 30 m away. */
export function gettingOff({ alighted }: Pick<TripProgress, 'alighted'>): Alighting | null {
  return alighted && alighted.distanceM < thresholds.arriveM ? alighted : null
}

export function roundDistance(m: number): number {
  return m > 200 ? Math.round(m / 50) * 50 : Math.round(m / 10) * 10
}

const lineOf = (leg: Leg): readonly LonLat[] => leg.geometry.coordinates
const endOf = (leg: Leg): Point | null => {
  const last = leg.geometry.coordinates.at(-1)
  return last ? { lat: last[1], lon: last[0] } : null
}

// Projection that never fails: a degenerate leg counts as its single point.
function project(leg: Leg, p: Point, fromM = 0, toM = Infinity) {
  const hit = projectOnLine(lineOf(leg), p, fromM, toM)
  if (hit) return hit
  const end = endOf(leg)
  return { alongM: 0, offsetM: end ? distanceM(p, end) : 0 }
}

export function startProgress(journey: Journey): TripProgress {
  const legLengthM = lineLengthM(lineOf(journey.legs[0]))
  return {
    legIndex: 0,
    alongM: 0,
    legLengthM,
    remainingM: legLengthM,
    offsetM: 0,
    straightM: null,
    status: 'no_location',
    lastFixAt: null,
    located: false,
    alighted: null,
  }
}

// Follows the rider toward the end of the bus leg they left; null once they reach it.
function followAlighting(prev: Alighting, journey: Journey, fix: Fix): Alighting | null {
  const bus = journey.legs[prev.legIndex]
  const lengthM = lineLengthM(lineOf(bus))
  const hit = project(bus, fix, Math.max(0, lengthM - prev.remainingM - thresholds.backtrackM))
  const remainingM = Math.min(prev.remainingM, Math.max(0, lengthM - hit.alongM))
  if (remainingM < thresholds.reachedM) return null
  const end = endOf(bus)
  return { legIndex: prev.legIndex, remainingM, distanceM: end ? distanceM(fix, end) : 0 }
}

export function advanceProgress(prev: TripProgress, journey: Journey, fix: Fix): TripProgress {
  // 1. Weak fixes keep the last reliable values.
  if (fix.accuracy > thresholds.poorAccuracyM) {
    return prev.status === 'arrived' ? prev : { ...prev, status: 'weak_signal' }
  }
  // 2. Arrival is final until the rider ends the trip.
  if (prev.status === 'arrived') return prev

  const legs = journey.legs
  const last = legs.length - 1
  const unbounded = prev.status === 'off_route'
    || (prev.lastFixAt !== null && fix.timestamp - prev.lastFixAt > thresholds.staleFixMs)
  const windowed = (leg: Leg, fromAlongM: number) =>
    project(leg, fix, Math.max(0, fromAlongM - thresholds.backtrackM), unbounded ? Infinity : fromAlongM + thresholds.windowM)

  let legIndex: number
  let alongM: number
  let offsetM: number
  if (!prev.located) {
    // 3. First fix: the earliest leg near the rider, without a window.
    const found = legs.findIndex(leg => project(leg, fix).offsetM < thresholds.offRouteM)
    legIndex = Math.max(found, 0)
    const hit = project(legs[legIndex], fix)
    alongM = hit.alongM
    offsetM = hit.offsetM
  } else {
    // 4. Search only a window around the last progress; progress never goes back.
    legIndex = prev.legIndex
    const hit = windowed(legs[legIndex], prev.alongM)
    alongM = Math.max(prev.alongM, hit.alongM)
    offsetM = hit.offsetM
  }
  let legLengthM = lineLengthM(lineOf(legs[legIndex]))
  let alighted = prev.alighted

  // 5. Advance (possibly over several legs) and re-evaluate the same fix.
  while (legIndex < last) {
    const current = legs[legIndex]
    // A bus leg is never left before boarding it, however short it is.
    if (current.kind === 'bus' && alongM < boardingM(legLengthM)) break
    const remainingM = Math.max(0, legLengthM - alongM)
    // Only near the start of the next leg and clearly closer to it, so a walk
    // that passes by the bus line further along does not skip ahead.
    const next = project(legs[legIndex + 1], fix, 0, thresholds.windowM)
    const closerToNext = next.alongM < thresholds.boardedM
      && next.offsetM < thresholds.nextLegM
      && next.offsetM + thresholds.nextLegMarginM < offsetM
    if (remainingM >= thresholds.arriveM && !closerToNext) break
    // Leaving a bus before its end: the rider still has to get off there.
    if (current.kind === 'bus') alighted = { legIndex, remainingM, distanceM: 0 }
    legIndex += 1
    const hit = windowed(legs[legIndex], 0)
    alongM = hit.alongM
    offsetM = hit.offsetM
    legLengthM = lineLengthM(lineOf(legs[legIndex]))
  }

  // 6. Off route: report it, but commit no progress from an off-route fix
  // (an unbounded projection could land on a later pass of the same street).
  if (offsetM > thresholds.offRouteM) {
    const end = endOf(legs[prev.legIndex])
    return {
      ...prev,
      offsetM,
      straightM: end ? distanceM(fix, end) : null,
      status: 'off_route',
      lastFixAt: fix.timestamp,
      located: true,
    }
  }

  // 7–9.
  const leg = legs[legIndex]
  const remainingM = Math.max(0, legLengthM - alongM)
  alighted = alighted && followAlighting(alighted, journey, fix)
  const base = { legIndex, alongM, legLengthM, remainingM, offsetM, straightM: null, lastFixAt: fix.timestamp, located: true, alighted }
  if (leg.kind === 'bus' && alongM < boardingM(legLengthM)) return { ...base, status: 'waiting' }
  // With a short final walk the destination is near B: the rider gets off before arriving.
  if (legIndex === last && remainingM <= thresholds.arriveM && !gettingOff(base)) return { ...base, status: 'arrived' }
  return { ...base, status: 'tracking' }
}
