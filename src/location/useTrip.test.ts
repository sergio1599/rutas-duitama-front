import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Alternative, Leg, TransferAlternative } from '../planner/types'
import type { Fix } from './progress'
import { useTrip } from './useTrip'

// Local plane around Duitama: x metres east, y metres north of the base point.
const BASE = { lat: 5.82, lon: -73.03 }
const M_PER_DEG = 111195
const at = (x: number, y: number) => ({
  lat: BASE.lat + y / M_PER_DEG,
  lon: BASE.lon + x / (M_PER_DEG * Math.cos((BASE.lat * Math.PI) / 180)),
})
const leg = (kind: Leg['kind'], from: [number, number], to: [number, number]): Leg => {
  const a = at(...from)
  const b = at(...to)
  return { kind, distance_m: 0, geometry: { type: 'LineString', coordinates: [[a.lon, a.lat], [b.lon, b.lat]] }, provenance: {} }
}
const journey = (id: string) => ({ id, route_code: '12', direction: 1, legs: [
  leg('walk', [0, 0], [100, 0]),
  leg('bus', [100, 0], [100, 600]),
  leg('walk', [100, 600], [200, 600]),
] }) as unknown as Alternative

let clock = 0
const fix = (x: number, y: number): Fix => ({ ...at(x, y), accuracy: 10, timestamp: (clock += 1000) })

type Props = { journey: Alternative | TransferAlternative | null; fix: Fix | null }

describe('useTrip', () => {
  it('starts inactive and computes progress from fixes once started', () => {
    const first = journey('j1')
    const { result, rerender } = renderHook((props: Props) => useTrip(props.journey, props.fix), { initialProps: <Props>{ journey: first, fix: fix(0, 0) } })
    expect(result.current.active).toBe(false)
    expect(result.current.progress).toBeNull()

    rerender({ journey: first, fix: fix(10, 0) })
    expect(result.current.progress).toBeNull()

    act(() => result.current.start())
    expect(result.current.active).toBe(true)
    // The held fix is applied right away.
    expect(result.current.progress).toMatchObject({ legIndex: 0, status: 'tracking', located: true })
    expect(Math.abs(result.current.progress!.remainingM - 90)).toBeLessThan(5)

    rerender({ journey: first, fix: fix(100, 0) })
    expect(result.current.progress).toMatchObject({ legIndex: 1, status: 'waiting' })

    const onBus = fix(100, 300)
    rerender({ journey: first, fix: onBus })
    expect(result.current.progress).toMatchObject({ legIndex: 1, status: 'tracking' })
    expect(Math.abs(result.current.progress!.remainingM - 300)).toBeLessThan(5)

    // Rerendering with the same fix does not advance again.
    const before = result.current.progress
    rerender({ journey: first, fix: onBus })
    expect(result.current.progress).toBe(before)

    act(() => result.current.finish())
    expect(result.current.active).toBe(false)
    expect(result.current.progress).toBeNull()
  })

  it('starts without location until a fix arrives', () => {
    const first = journey('j1')
    const { result, rerender } = renderHook((props: Props) => useTrip(props.journey, props.fix), { initialProps: <Props>{ journey: first, fix: null } })
    act(() => result.current.start())
    expect(result.current.progress).toMatchObject({ status: 'no_location', located: false })
    rerender({ journey: first, fix: fix(0, 0) })
    expect(result.current.progress).toMatchObject({ status: 'tracking', located: true })
  })

  it('finishes when the journey id changes or becomes null', () => {
    const first = journey('j1')
    const current = fix(0, 0)
    const { result, rerender } = renderHook((props: Props) => useTrip(props.journey, props.fix), { initialProps: <Props>{ journey: first, fix: current } })
    act(() => result.current.start())
    // A new object with the same id keeps the trip.
    rerender({ journey: { ...first }, fix: current })
    expect(result.current.active).toBe(true)
    rerender({ journey: journey('j2'), fix: current })
    expect(result.current.active).toBe(false)
    expect(result.current.progress).toBeNull()

    act(() => result.current.start())
    expect(result.current.active).toBe(true)
    rerender({ journey: null, fix: current })
    expect(result.current.active).toBe(false)
    // Coming back to the same journey does not restart the trip by itself.
    rerender({ journey: journey('j2'), fix: current })
    expect(result.current.active).toBe(false)
  })
})

