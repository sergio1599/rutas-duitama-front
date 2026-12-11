import { describe, expect, it } from 'vitest'
import options from '../../docs/contracts/direct-planner-v1/options-examples.json'
import type { Alternative, Leg, TransferAlternative } from '../planner/types'
import { advanceProgress, boardingM, gettingOff, legTarget, roundDistance, startProgress, thresholds, type Fix, type TripProgress } from './progress'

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

// Contract-like shapes: 0 m walks after a bus, and a 27 m bus leg.
const zeroFinalWalk = { legs: [
  makeLeg('walk', [0, 0], [100, 0]),
  makeLeg('bus', [100, 0], [100, 600]),
  makeLeg('walk', [100, 600], [100, 600]),
] } as unknown as Alternative
const zeroTransferWalk = { kind: 'transfer', legs: [
  makeLeg('walk', [0, 0], [100, 0]),
  makeLeg('bus', [100, 0], [100, 600]),
  makeLeg('walk', [100, 600], [100, 600]),
  makeLeg('bus', [100, 600], [700, 600]),
  makeLeg('walk', [700, 600], [800, 600]),
] } as unknown as TransferAlternative
const shortBus = { legs: [
  makeLeg('walk', [0, 0], [100, 0]),
  makeLeg('bus', [100, 0], [100, 27]),
  makeLeg('walk', [100, 27], [200, 27]),
] } as unknown as Alternative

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

  it('keeps a 0 m transfer walk from jumping onto the second bus before the rider gets off', () => {
    const before = run(zeroTransferWalk, fix(100, 0), fix(100, 300), fix(100, 580))
    // The engine moves on to wait for bus 2, but records that the rider must still get off at 1.
    expect(before).toMatchObject({ legIndex: 3, status: 'waiting', alighted: { legIndex: 1 } })
    expect(before.alighted!.distanceM).toBeCloseTo(20, 0)
    expect(gettingOff(before)).not.toBeNull()
    const atOne = advanceProgress(before, zeroTransferWalk, fix(100, 600))
    expect(atOne).toMatchObject({ legIndex: 3, status: 'waiting', alighted: null })
    expect(gettingOff(atOne)).toBeNull()
    const onBusTwo = advanceProgress(atOne, zeroTransferWalk, fix(300, 600))
    expect(onBusTwo).toMatchObject({ legIndex: 3, status: 'tracking', alighted: null })
  })

  it('does not arrive on a 0 m final walk until the rider reaches B', () => {
    const before = run(zeroFinalWalk, fix(100, 0), fix(100, 300), fix(100, 580))
    expect(before).toMatchObject({ legIndex: 2, status: 'tracking', alighted: { legIndex: 1 } })
    expect(gettingOff(before)).not.toBeNull()
    const closer = advanceProgress(before, zeroFinalWalk, fix(100, 586))
    expect(closer).toMatchObject({ legIndex: 2, status: 'tracking' })
    expect(closer.alighted!.remainingM).toBeCloseTo(14, 0)
    // Jitter back does not undo the approach.
    expect(advanceProgress(closer, zeroFinalWalk, fix(100, 583)).alighted!.remainingM).toBe(closer.alighted!.remainingM)
    // Within 12 m of B (or the fix's accuracy, up to 25 m) the rider is at B.
    const atB = advanceProgress(closer, zeroFinalWalk, fix(100, 590))
    expect(atB).toMatchObject({ legIndex: 2, status: 'arrived', alighted: null })
    // Still on the bus 31 m before B: neither arrived nor getting off.
    const early = run(zeroFinalWalk, fix(100, 0), fix(100, 300), fix(100, 569))
    expect(early).toMatchObject({ legIndex: 1, status: 'tracking', alighted: null })
  })

  it('waits at A for a bus leg shorter than 30 m instead of skipping it', () => {
    const atA = run(shortBus, fix(0, 0), fix(100, 0))
    expect(atA).toMatchObject({ legIndex: 1, status: 'waiting', alighted: null })
    const started = advanceProgress(atA, shortBus, fix(100, 8))
    expect(started).toMatchObject({ legIndex: 1, status: 'waiting' })
    // Past half the leg the rider is on board, and already within 30 m of B: get off.
    const half = advanceProgress(started, shortBus, fix(100, 15))
    expect(half).toMatchObject({ legIndex: 2, status: 'tracking', alighted: { legIndex: 1 } })
    expect(gettingOff(half)).not.toBeNull()
    expect(boardingM(27)).toBe(13.5)
    expect(boardingM(600)).toBe(thresholds.boardedM)
  })

  it('walks the contract transfer with a 27 m first bus and 0 m walks stage by stage', () => {
    // Real planner output: walk 26 m to A, bus 27 m to 1, 0 m walk, bus 127 m to B, 0 m walk.
    const journey = options.options_responses[0].alternatives[6] as unknown as TransferAlternative
    expect(journey.legs.map(l => Math.round(l.distance_m))).toEqual([26, 27, 0, 127, 0])
    const along = (leg: number, share: number) => {
      const [[lon0, lat0], [lon1, lat1]] = journey.legs[leg].geometry.coordinates.slice(-2)
      return { lat: lat0 + (lat1 - lat0) * share, lon: lon0 + (lon1 - lon0) * share, accuracy: 5, timestamp: (clock += 1000) }
    }
    const vertex = (leg: number, index: number) => {
      const [lon, lat] = journey.legs[leg].geometry.coordinates.at(index)!
      return { lat, lon, accuracy: 5, timestamp: (clock += 1000) }
    }
    const atA = run(journey, vertex(1, 0))
    expect(atA).toMatchObject({ legIndex: 1, status: 'waiting', alighted: null })
    // The middle vertex of the 27 m bus: on board, 1 is 6 m ahead, so the rider is already at 1.
    const nearOne = advanceProgress(atA, journey, vertex(1, 1))
    expect(nearOne).toMatchObject({ legIndex: 3, status: 'waiting', alighted: null })
    expect(gettingOff(nearOne)).toBeNull()
    const atOne = advanceProgress(nearOne, journey, vertex(1, -1))
    expect(atOne).toMatchObject({ legIndex: 3, status: 'waiting', alighted: null })
    const busTwo = advanceProgress(atOne, journey, along(3, .6))
    expect(busTwo).toMatchObject({ legIndex: 3, status: 'tracking' })
    const nearB = advanceProgress(busTwo, journey, along(3, 1 - 20 / 126.55))
    expect(nearB).toMatchObject({ legIndex: 4, status: 'tracking', alighted: { legIndex: 3 } })
    expect(advanceProgress(nearB, journey, vertex(3, -1))).toMatchObject({ legIndex: 4, status: 'arrived', alighted: null })
  })

  // Deterministic GPS noise: each fix lands up to `radius` metres from the true position.
  const jitter = (seed: number) => {
    let state = seed >>> 0
    const next = () => {
      state = (state + 0x6d2b79f5) >>> 0
      let t = state
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    return (x: number, y: number, radius: number, accuracy: number): Fix => {
      const angle = next() * 2 * Math.PI
      const r = Math.sqrt(next()) * radius
      return fix(x + r * Math.cos(angle), y + r * Math.sin(angle), { accuracy })
    }
  }

  it.each([10, 15, 20, 25])('waits for bus 2 within a few jittered fixes %i m short of a 0 m-walk transfer point', short => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const noisy = jitter(seed * 100 + short)
      let p = run(zeroTransferWalk, fix(100, 0), fix(100, 300))
      const waitingForTwo: boolean[] = []
      for (let i = 0; i < 10; i += 1) {
        // Standing still, readings scattered up to 20 m around the rider, accuracy 20 m (urban GPS).
        p = advanceProgress(p, zeroTransferWalk, noisy(100, 600 - short, 20, 20))
        waitingForTwo.push(p.legIndex === 3 && p.status === 'waiting' && gettingOff(p) === null)
      }
      // «Espera la buseta 7 en 2» within a few readings, and «Bájate aquí (1)» never comes back.
      const first = waitingForTwo.indexOf(true)
      expect(first).toBeGreaterThanOrEqual(0)
      expect(first).toBeLessThan(3)
      expect(waitingForTwo.slice(first).every(Boolean)).toBe(true)
    }
  })

  it('arrives at a destination 22 m off the end of the bus line, behind it', () => {
    // The final walk heads back beside the bus line: the destination projects 9 m before B.
    const side = { legs: [
      makeLeg('walk', [0, 0], [100, 0]),
      makeLeg('bus', [100, 0], [100, 600]),
      makeLeg('walk', [100, 600], [120, 591]),
    ] } as unknown as Alternative
    const nearB = run(side, fix(100, 0), fix(100, 300), fix(100, 580))
    // Still nearer B than the destination: get off first.
    expect(nearB).toMatchObject({ legIndex: 2, status: 'tracking', alighted: { legIndex: 1 } })
    expect(gettingOff(nearB)).not.toBeNull()
    const noisy = jitter(7)
    let p = nearB
    for (let i = 0; i < 4; i += 1) p = advanceProgress(p, side, noisy(120, 591, 6, 10))
    expect(p).toMatchObject({ legIndex: 2, status: 'arrived', alighted: null })
  })

  it('never asks to get off at 1 again on bus 2, even where its route passes back near 1', () => {
    // Bus 2 loops east and back west 15 m south of 1, then heads north 18 m east of it.
    const loop = { kind: 'transfer', legs: [
      makeLeg('walk', [0, 0], [100, 0]),
      makeLeg('bus', [100, 0], [100, 600]),
      makeLeg('walk', [100, 600], [100, 600]),
      { ...makeLeg('bus', [100, 600], [118, 1200]), geometry: { type: 'LineString', coordinates: [[100, 600], [160, 600], [160, 585], [118, 585], [118, 1200]].map(([x, y]) => { const q = at(x, y); return [q.lon, q.lat] }) } },
      makeLeg('walk', [118, 1200], [218, 1200]),
    ] } as unknown as TransferAlternative
    const waiting = run(loop, fix(100, 0), fix(100, 300), fix(100, 585))
    expect(waiting).toMatchObject({ legIndex: 3, status: 'waiting', alighted: { legIndex: 1 } })
    // The next reading is already on bus 2 where it passes 23 m from 1 (bus 1 projecting 15 m short of it):
    // only boarding bus 2 clears the get-off prompt here.
    const onBusTwo = advanceProgress(waiting, loop, fix(118, 585))
    expect(onBusTwo).toMatchObject({ legIndex: 3, status: 'tracking', alighted: null })
    const later = [fix(130, 600), fix(160, 595), fix(130, 585), fix(118, 590)]
      .reduce((p, f) => advanceProgress(p, loop, f), waiting)
    expect(later).toMatchObject({ legIndex: 3, status: 'tracking', alighted: null })
    expect(gettingOff(later)).toBeNull()
  })

  it('rounds distances', () => {
    expect(roundDistance(347)).toBe(350)
    expect(roundDistance(212)).toBe(200)
    expect(roundDistance(137)).toBe(140)
  })
})
