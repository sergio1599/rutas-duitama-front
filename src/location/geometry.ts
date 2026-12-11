import type { Point } from '../planner/types'

export type LonLat = readonly [number, number]

export type Projection = { alongM: number; offsetM: number; point: Point }

// Bounds of the documented routes, with a margin for nearby streets.
export const duitamaCoverage = { south: 5.755, north: 5.877, west: -73.098, east: -72.982 }

const EARTH_RADIUS_M = 6371008.8
const rad = (deg: number) => (deg * Math.PI) / 180

export function insideCoverage(p: Point): boolean {
  return p.lat >= duitamaCoverage.south && p.lat <= duitamaCoverage.north
    && p.lon >= duitamaCoverage.west && p.lon <= duitamaCoverage.east
}

export function distanceM(a: Point, b: Point): number {
  const dLat = rad(b.lat - a.lat)
  const dLon = rad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)))
}

const toPoint = ([lon, lat]: LonLat): Point => ({ lat, lon })

export function lineLengthM(line: readonly LonLat[]): number {
  let total = 0
  for (let i = 1; i < line.length; i++) total += distanceM(toPoint(line[i - 1]), toPoint(line[i]))
  return total
}

export function projectOnLine(line: readonly LonLat[], p: Point, fromM = 0, toM = Infinity): Projection | null {
  if (line.length < 2) return null
  let best: Projection | null = null
  let start = 0
  for (let i = 1; i < line.length; i++) {
    const a = toPoint(line[i - 1])
    const b = toPoint(line[i])
    const length = distanceM(a, b)
    // Part of this segment inside the window, as distances from its start.
    const lo = Math.max(fromM - start, 0)
    const hi = Math.min(toM - start, length)
    if (lo <= hi) {
      // Local equirectangular plane in metres, centred on the segment start.
      const cos = Math.cos(rad((a.lat + b.lat) / 2))
      const mPerDeg = (EARTH_RADIUS_M * Math.PI) / 180
      const bx = (b.lon - a.lon) * cos * mPerDeg
      const by = (b.lat - a.lat) * mPerDeg
      const px = (p.lon - a.lon) * cos * mPerDeg
      const py = (p.lat - a.lat) * mPerDeg
      const len2 = bx * bx + by * by
      const raw = len2 === 0 ? 0 : (px * bx + py * by) / len2
      const t = length === 0 ? 0 : Math.min(Math.max(raw, lo / length), hi / length)
      const point = { lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t }
      const offsetM = distanceM(p, point)
      if (!best || offsetM < best.offsetM) best = { alongM: start + length * t, offsetM, point }
    }
    start += length
  }
  return best
}
