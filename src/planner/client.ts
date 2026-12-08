import manifest from '../../public/data/catalog/manifest.json'
import catalog from '../../public/data/catalog/catalog.json'
import type { DirectQuery, PlanResult, PlacesResult, Point, SuggestedPoint } from './types'

export class PlannerError extends Error { override name = 'PlannerError' }
function invalid(): never { throw new PlannerError('Respuesta incompatible del planificador.') }
function obj(value: unknown, keys: string[]): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) invalid()
  const result = value as Record<string, unknown>
  if (Object.keys(result).some(key => !keys.includes(key))) invalid()
  return result
}
function num(value: unknown, min = 0, max = Infinity): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) invalid()
  return value
}
function text(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0) invalid()
  return value
}
function point(value: unknown): Point {
  const p = obj(value, ['lat', 'lon'])
  return { lat: num(p.lat, -90, 90), lon: num(p.lon, -180, 180) }
}
function same(coordinate: unknown, p: Point, toleranceM = 0.12) {
  if (!Array.isArray(coordinate) || coordinate.length !== 2) invalid()
  const lon = num(coordinate[0], -180, 180)
  const lat = num(coordinate[1], -90, 90)
  const rad = Math.PI / 180
  const h = Math.sin((lat - p.lat) * rad / 2) ** 2 + Math.cos(lat * rad) * Math.cos(p.lat * rad) * Math.sin((lon - p.lon) * rad / 2) ** 2
  if (2 * 6371008.8 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h))) > toleranceM) invalid()
}
function suggested(value: unknown): SuggestedPoint {
  const s = obj(value, ['kind', 'position', 'gap_m', 'walking_endpoint', 'stopping_validity', 'access_validity'])
  const p = obj(s.position, ['segment_index', 'fraction', 'distance_m', 'point'])
  if (s.kind !== 'suggested' || s.stopping_validity !== 'unverified' || s.access_validity !== 'unverified') invalid()
  if (!Number.isInteger(num(p.segment_index))) invalid()
  num(p.fraction, 0, 1)
  num(p.distance_m)
  num(s.gap_m, 0, 15)
  point(p.point)
  point(s.walking_endpoint)
  return value as SuggestedPoint
}
export function parsePlanResult(input: unknown, query: DirectQuery): PlanResult {
  const r = obj(input, ['schema_version', 'catalog', 'outcome', 'alternatives', 'search_limited', 'provider_incomplete', 'operational_validity'])
  const version = obj(r.catalog, ['sha256', 'source_commit'])
  if (version.sha256 !== manifest.catalog_sha256 || version.source_commit !== catalog.source.commit) {
    throw new PlannerError('Versión incompatible del catálogo. El explorador histórico sigue disponible.')
  }
  if (r.schema_version !== 1 || r.operational_validity !== 'unverified') invalid()
  if (typeof r.search_limited !== 'boolean' || typeof r.provider_incomplete !== 'boolean') invalid()
  if (!['ready', 'no_direct', 'outside_coverage', 'points_too_close'].includes(String(r.outcome))) invalid()
  if (!Array.isArray(r.alternatives) || r.alternatives.length > 3) invalid()
  if (r.outcome === 'ready' ? r.alternatives.length === 0 : r.alternatives.length !== 0) invalid()
  const seen = new Set<string>()
  for (const value of r.alternatives) {
    const a = obj(value, ['id', 'pattern_id', 'route_code', 'direction', 'operator', 'boarding', 'alighting', 'legs', 'operational_validity'])
    const id = text(a.pattern_id)
    const entry = catalog.routes.find(e => e.id === id)
    text(a.id)
    if (!entry || seen.has(id)) invalid()
    if (a.route_code !== entry.route_code || a.direction !== entry.direction || a.operator !== entry.operator || a.operational_validity !== 'unverified') invalid()
    seen.add(id)
    const b = suggested(a.boarding)
    const d = suggested(a.alighting)
    if (d.position.distance_m <= b.position.distance_m || d.position.segment_index < b.position.segment_index) invalid()
    if (d.position.segment_index === b.position.segment_index && d.position.fraction <= b.position.fraction) invalid()
    if (!Array.isArray(a.legs) || a.legs.length !== 3) invalid()
    const endpoints = [[query.origin, b.walking_endpoint], [b.position.point, d.position.point], [d.walking_endpoint, query.destination]]
    a.legs.forEach((value, i) => {
      const leg = obj(value, ['kind', 'distance_m', 'geometry', 'provenance'])
      const geometry = obj(leg.geometry, ['type', 'coordinates'])
      const provenance = obj(leg.provenance, i === 1 ? ['pattern_id', 'source_sha256', 'geometry_sha256'] : ['provider'])
      if (leg.kind !== (i === 1 ? 'bus' : 'walk') || geometry.type !== 'LineString') invalid()
      if (!Array.isArray(geometry.coordinates) || geometry.coordinates.length < 2) invalid()
      num(leg.distance_m, i === 1 ? 25 : 0, i === 1 ? Infinity : query.max_walk_m)
      for (const c of geometry.coordinates) {
        if (!Array.isArray(c) || c.length !== 2) invalid()
        num(c[0], -180, 180)
        num(c[1], -90, 90)
      }
      same(geometry.coordinates[0], endpoints[i][0], i === 0 ? 15 : 0.12)
      same(geometry.coordinates.at(-1), endpoints[i][1], i === 2 ? 15 : 0.12)
      if (i === 1) {
        if (provenance.pattern_id !== id || provenance.source_sha256 !== entry.source.sha256 || provenance.geometry_sha256 !== entry.geometry?.sha256) invalid()
      } else {
        text(provenance.provider)
      }
    })
  }
  return input as PlanResult
}
export function parsePlacesResult(input: unknown): PlacesResult {
  const r = obj(input, ['schema_version', 'places'])
  if (r.schema_version !== 1 || !Array.isArray(r.places) || r.places.length > 5) invalid()
  const seen = new Set<string>()
  for (const value of r.places) {
    const p = obj(value, ['id', 'label', 'point'])
    const id = text(p.id)
    text(p.label)
    point(p.point)
    if (seen.has(id)) invalid()
    seen.add(id)
  }
  return input as PlacesResult
}
export function apiUrl(path: string): string {
  try {
    const base = new URL(import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/')
    if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password) invalid()
    base.pathname = base.pathname.replace(/\/?$/, '/')
    return new URL(`api/v1/${path}`, base).href
  } catch {
    throw new PlannerError('Configuración inválida de la API.')
  }
}
async function post(path: string, body: unknown, signal: AbortSignal): Promise<unknown> {
  try {
    const response = await fetch(apiUrl(path), {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body), signal})
    if (!response.ok) {
      throw new PlannerError(response.status === 422 ? 'Entrada inválida.' : response.status === 504 ? 'La búsqueda agotó el plazo.' : 'Proveedor no disponible. Intenta de nuevo; el explorador sigue disponible.')
    }
    return await response.json()
  } catch (error) {
    if (error instanceof Error && (error.name === 'AbortError' || error instanceof PlannerError)) throw error
    throw new PlannerError('No se pudo conectar con el planificador. El explorador sigue disponible.')
  }
}
export async function searchPlaces(query: string, signal: AbortSignal): Promise<PlacesResult> {
  if (query.trim().length < 3 || query.trim().length > 120) throw new PlannerError('Escribe entre 3 y 120 caracteres.')
  return parsePlacesResult(await post('places/search', {query: query.trim()}, signal))
}
export function parseReverseResult(input: unknown): {schema_version:1;label:string|null;approximate:true} {
  const r = obj(input,['schema_version','label','approximate'])
  if (r.schema_version !== 1 || r.approximate !== true) invalid()
  if (r.label !== null) text(r.label)
  return input as {schema_version:1;label:string|null;approximate:true}
}
export async function reversePlace(p: Point, signal: AbortSignal) {
  point(p)
  return parseReverseResult(await post('places/reverse',{point:p},signal))
}
export async function planDirect(query: DirectQuery, signal: AbortSignal): Promise<PlanResult> {
  point(query.origin)
  point(query.destination)
  if (![300, 500, 800].includes(query.max_walk_m)) invalid()
  return parsePlanResult(await post('journeys/direct', query, signal), query)
}
