import { describe, expect, it } from 'vitest'
import type { Alternative, Leg, TransferAlternative } from '../planner/types'
import { advanceProgress, legTarget, roundDistance, startProgress, thresholds, type Fix, type TripProgress } from './progress'

// Local plane around Duitama: x metres east, y metres north of the base point.
const BASE = { lat: 5.82, lon: -73.03 }
const M_PER_DEG = 111195
const at = (x: number, y: number) => ({
  lat: BASE.lat + y / M_PER_DEG,
  lon: BASE.lon + x / (M_PER_DEG * Math.cos((BASE.lat * Math.PI) / 180)),
})
type XY = [number, number]
const makeLeg = (kind: Leg['kind'], from: XY, to: XY): Leg => {
  const a = at(...from)
  const b = at(...to)
  return {
    kind,
    distance_m: Math.hypot(to[0] - from[0], to[1] - from[1]),
    geometry: { type: 'LineString', coordinates: [[a.lon, a.lat], [b.lon, b.lat]] },
    provenance: {},
  }
}

// Walk 100 m east to A, bus 600 m north to B, walk 100 m east to the destination.
const direct = { legs: [
  makeLeg('walk', [0, 0], [100, 0]),
  makeLeg('bus', [100, 0], [100, 600]),
  makeLeg('walk', [100, 600], [200, 600]),
] } as unknown as Alternative

// Walk to A, bus to 1, walk to 2, bus to B, walk to the destination.
const transfer = { kind: 'transfer', legs: [
  makeLeg('walk', [0, 0], [100, 0]),
  makeLeg('bus', [100, 0], [100, 600]),
  makeLeg('walk', [100, 600], [200, 600]),
  makeLeg('bus', [200, 600], [200, 1200]),
  makeLeg('walk', [200, 1200], [300, 1200]),
] } as unknown as TransferAlternative

let clock = 0
const fix = (x: number, y: number, extra: Partial<Fix> = {}): Fix => ({ ...at(x, y), accuracy: 10, timestamp: (clock += 1000), ...extra })

const run = (journey: Alternative | TransferAlternative, ...fixes: Fix[]) =>
  fixes.reduce<TripProgress>((p, f) => advanceProgress(p, journey, f), startProgress(journey))

describe('trip progress', () => {
  it('starts without location on the first leg', () => {
    const p = startProgress(direct)
    expect(p).toMatchObject({ legIndex: 0, status: 'no_location', located: false, lastFixAt: null, straightM: null, alongM: 0 })
    expect(p.legLengthM).toBeCloseTo(100, -1)
  })

  it('walks to A then waits at A before boarding', () => {
    const atOrigin = run(direct, fix(0, 0))
    expect(atOrigin).toMatchObject({ legIndex: 0, status: 'tracking', located: true })
    expect(atOrigin.remainingM).toBeCloseTo(100, -1)
    const atA = advanceProgress(atOrigin, direct, fix(100, 0))
    expect(atA).toMatchObject({ legIndex: 1, status: 'waiting' })
  })

  it('tracks the bus leg after 60 m and reports remaining', () => {
    const p = run(direct, fix(0, 0), fix(100, 0), fix(100, 150), fix(100, 300))
    expect(p).toMatchObject({ legIndex: 1, status: 'tracking' })
    expect(Math.abs(p.remainingM - 300)).toBeLessThan(5)
  })

  it('never moves backwards on jitter', () => {
    const p = run(direct, fix(100, 0), fix(100, 300))
    const back = advanceProgress(p, direct, fix(100, 270))
    expect(back.alongM).toBe(p.alongM)
    expect(back.status).toBe('tracking')
  })

  it('ignores weak fixes but keeps the last values', () => {
    const p = run(direct, fix(100, 0), fix(100, 300))
    const weak = advanceProgress(p, direct, fix(100, 500, { accuracy: 150 }))
    expect(weak).toEqual({ ...p, status: 'weak_signal' })
  })

  it('flags off route with straight distance to the target', () => {
    const p = run(direct, fix(100, 0), fix(100, 300))
    const off = advanceProgress(p, direct, fix(220, 300))
    expect(off.status).toBe('off_route')
    expect(off.offsetM).toBeGreaterThan(thresholds.offRouteM)
    expect(off.straightM).toBeGreaterThan(0)
    expect(off.straightM).toBeCloseTo(Math.hypot(120, 300), -1)
  })

  it('re-acquires further along after an off-route stretch', () => {
    const p = run(direct, fix(100, 0), fix(100, 100), fix(220, 300))
    expect(p.status).toBe('off_route')
    const back = advanceProgress(p, direct, fix(100, 550))
    expect(back.status).toBe('tracking')
    expect(Math.abs(back.alongM - 550)).toBeLessThan(5)
  })

  it('does not commit progress from an off-route fix nearer a later pass of the street', () => {
    // Bus goes 1100 m north, then comes back south on a carriageway 40 m east.
    const outAndBack = { legs: [
      makeLeg('walk', [-100, 0], [0, 0]),
      { ...makeLeg('bus', [0, 0], [0, 1100]), geometry: { type: 'LineString', coordinates: [[0, 0], [0, 1100], [40, 1100], [40, 0]].map(([x, y]) => { const p = at(x, y); return [p.lon, p.lat] }) } },
      makeLeg('walk', [40, 0], [140, 0]),
    ] } as unknown as Alternative
    const p = run(outAndBack, fix(0, 0), fix(0, 100))
    expect(p).toMatchObject({ legIndex: 1, status: 'tracking' })
    const off = run(outAndBack, fix(0, 0), fix(0, 100), fix(130, 100), fix(125, 120))
    expect(off).toMatchObject({ legIndex: 1, status: 'off_route', alongM: p.alongM, remainingM: p.remainingM, legLengthM: p.legLengthM })
    expect(off.offsetM).toBeGreaterThan(thresholds.offRouteM)
  })

  it('advances when clearly closer to the start of the next leg', () => {
    // 50 m off the walk (32 m left on it), 32 m from the bus line 50 m after A.
    const p = run(direct, fix(0, 0), fix(68, 50))
    expect(p).toMatchObject({ legIndex: 1, status: 'waiting' })
  })

  it('does not skip onto the bus leg where the walk passes near it further along', () => {
    // Walk 200 m south beside the bus line, then 60 m west to A; the bus goes north from A.
    const journey = { legs: [
      { ...makeLeg('walk', [60, 200], [0, 0]), geometry: { type: 'LineString', coordinates: [[60, 200], [60, 0], [0, 0]].map(([x, y]) => { const p = at(x, y); return [p.lon, p.lat] }) } },
      makeLeg('bus', [0, 0], [0, 600]),
      makeLeg('walk', [0, 600], [100, 600]),
    ] } as unknown as Alternative
    // 45 m from the walk, 15 m from the bus line at bus-along 200.
    const p = run(journey, fix(60, 200), fix(15, 200))
    expect(p).toMatchObject({ legIndex: 0, status: 'tracking' })
  })

  it('re-acquires further along after a stale gap', () => {
    const p = run(direct, fix(100, 0), fix(100, 100))
    const later = advanceProgress(p, direct, fix(100, 550, { timestamp: p.lastFixAt! + 5 * 60_000 }))
    expect(later.status).toBe('tracking')
    expect(Math.abs(later.alongM - 550)).toBeLessThan(5)
  })

  it('keeps the window bounded without a stale gap', () => {
    const p = run(direct, fix(100, 0), fix(100, 100))
    const jump = advanceProgress(p, direct, fix(100, 550))
    expect(Math.abs(jump.alongM - (100 + thresholds.windowM))).toBeLessThan(5)
  })

  it('starts mid-route when the first fix is already on the bus', () => {
    const p = run(direct, fix(100, 300))
    expect(p).toMatchObject({ legIndex: 1, status: 'tracking', located: true })
    expect(Math.abs(p.alongM - 300)).toBeLessThan(5)
  })

  it('stays on the first leg off route when the first fix is far from every leg', () => {
    const p = run(direct, fix(-500, -500))
    expect(p).toMatchObject({ legIndex: 0, status: 'off_route', located: true })
    expect(p.straightM).toBeGreaterThan(0)
  })

  it('advances through a transfer and labels targets A,1,2,B,destination', () => {
    const labels: string[] = []
    let p = startProgress(transfer)
    const steps: [Fix, number, TripProgress['status']][] = [
      [fix(0, 0), 0, 'tracking'],
      [fix(100, 0), 1, 'waiting'],
      [fix(100, 300), 1, 'tracking'],
      [fix(100, 600), 2, 'tracking'],
      [fix(200, 600), 3, 'waiting'],
      [fix(200, 900), 3, 'tracking'],
      [fix(200, 1200), 4, 'tracking'],
      [fix(300, 1200), 4, 'arrived'],
    ]
    for (const [f, legIndex, status] of steps) {
      p = advanceProgress(p, transfer, f)
      expect(p).toMatchObject({ legIndex, status })
      labels.push(legTarget(transfer, p.legIndex).label)
    }
    expect([...new Set(labels)]).toEqual(['A', '1', '2', 'B', 'destination'])
    expect([0, 1, 2, 3, 4].map(i => legTarget(transfer, i).kind)).toEqual(['board', 'alight', 'board', 'alight', 'destination'])
    expect([0, 1, 2].map(i => legTarget(direct, i))).toEqual([
      { label: 'A', kind: 'board' },
      { label: 'B', kind: 'alight' },
      { label: 'destination', kind: 'destination' },
    ])
  })

  it('arrives within 30 m of the destination and stays arrived', () => {
    const p = run(direct, fix(100, 600), fix(150, 600), fix(180, 600))
    expect(p).toMatchObject({ legIndex: 2, status: 'arrived' })
    expect(advanceProgress(p, direct, fix(0, 0))).toBe(p)
    expect(advanceProgress(p, direct, fix(0, 0, { accuracy: 500 })).status).toBe('arrived')
  })

  it('handles zero-length walk legs without NaN', () => {
    const journey = { legs: [
      makeLeg('walk', [0, 0], [0, 0]),
      makeLeg('bus', [0, 0], [0, 600]),
      makeLeg('walk', [0, 600], [0, 600]),
    ] } as unknown as Alternative
    const numbers = (p: TripProgress) => [p.alongM, p.legLengthM, p.remainingM, p.offsetM]
    const start = startProgress(journey)
    expect(numbers(start).some(Number.isNaN)).toBe(false)
    const p = advanceProgress(start, journey, fix(0, 0))
    expect(numbers(p).some(Number.isNaN)).toBe(false)
    expect(p).toMatchObject({ legIndex: 1, status: 'waiting' })
    const end = run(journey, fix(0, 0), fix(0, 300), fix(0, 600))
    expect(numbers(end).some(Number.isNaN)).toBe(false)
    expect(end).toMatchObject({ legIndex: 2, status: 'arrived' })
  })

  it('rounds distances', () => {
    expect(roundDistance(347)).toBe(350)
    expect(roundDistance(212)).toBe(200)
    expect(roundDistance(137)).toBe(140)
  })
})
