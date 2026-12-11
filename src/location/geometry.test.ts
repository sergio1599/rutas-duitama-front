import { describe, expect, it } from 'vitest'
import { distanceM, insideCoverage, lineLengthM, projectOnLine, type LonLat } from './geometry'

const line: LonLat[] = [[-73.03, 5.82], [-73.03, 5.83], [-73.02, 5.83]] // norte y luego este

describe('route geometry', () => {
  it('measures ~1112 m per 0.01° of latitude', () => {
    expect(distanceM({ lat: 5.82, lon: -73.03 }, { lat: 5.83, lon: -73.03 })).toBeCloseTo(1112, -1)
  })

  it('sums segment lengths', () => {
    expect(lineLengthM(line)).toBeCloseTo(1112 + 1106, -1)
  })

  it('projects onto the nearest segment with along and offset', () => {
    const p = projectOnLine(line, { lat: 5.825, lon: -73.0301 })!
    expect(p.alongM).toBeCloseTo(556, -1)
    expect(p.offsetM).toBeCloseTo(11, 0)
  })

  it('respects the window on a line that repeats a street', () => {
    const loop: LonLat[] = [[-73.03, 5.82], [-73.03, 5.83], [-73.0301, 5.82]] // ida y vuelta por la misma calle
    const p = { lat: 5.821, lon: -73.03005 }
    expect(projectOnLine(loop, p, 0, 400)!.alongM).toBeLessThan(400)
    expect(projectOnLine(loop, p, 1200)!.alongM).toBeGreaterThan(2000)
  })

  it('clamps a fix outside the window to the window edge', () => {
    const north: LonLat[] = [[-73.03, 5.82], [-73.03, 5.83]]
    const ahead = projectOnLine(north, { lat: 5.82 + 700 / 111195, lon: -73.03 }, 0, 400)!
    expect(ahead.alongM).toBeCloseTo(400, 3)
    expect(ahead.offsetM).toBeCloseTo(300, -1)
    const behind = projectOnLine(north, { lat: 5.82 + 100 / 111195, lon: -73.03 }, 300, 800)!
    expect(behind.alongM).toBeCloseTo(300, 6)
  })

  it('handles a zero-length line', () => {
    const z: LonLat[] = [[-73.03, 5.82], [-73.03, 5.82]]
    expect(lineLengthM(z)).toBe(0)
    expect(projectOnLine(z, { lat: 5.82, lon: -73.03 })!.alongM).toBe(0)
  })

  it('returns null for fewer than two points', () => {
    expect(projectOnLine([[-73.03, 5.82]], { lat: 5.82, lon: -73.03 })).toBeNull()
  })

  it('returns null for an empty window', () => {
    expect(projectOnLine(line, { lat: 5.825, lon: -73.03 }, 5000)).toBeNull()
  })

  it('checks coverage bounds', () => {
    expect(insideCoverage({ lat: 5.825, lon: -73.035 })).toBe(true)
    expect(insideCoverage({ lat: 4.71, lon: -74.07 })).toBe(false)
  })
})
