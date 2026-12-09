import manifest from '../../public/data/catalog/manifest.json'
import catalog from '../../public/data/catalog/catalog.json'
import type { DirectQuery, JourneyOptionsResult, PlanResult, PlacesResult, Point, SuggestedPoint } from './types'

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
  const distance = 2 * 6371008.8 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)))
  if (distance > toleranceM) invalid()
  return distance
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
const directResultLimit = 3
const directOptionLimit = 6
const transferOptionLimit = 3

function resultAlternatives(input: unknown, emptyOutcome: 'no_direct' | 'no_journey', limit: number): unknown[] {
  const r = obj(input, ['schema_version', 'catalog', 'outcome', 'alternatives', 'search_limited', 'provider_incomplete', 'operational_validity'])
  const version = obj(r.catalog, ['sha256', 'source_commit'])
  if (version.sha256 !== manifest.catalog_sha256 || version.source_commit !== catalog.source.commit) {
    throw new PlannerError('Versión incompatible del catálogo. El explorador histórico sigue disponible.')
  }
  if (r.schema_version !== 1 || r.operational_validity !== 'unverified') invalid()
  if (typeof r.search_limited !== 'boolean' || typeof r.provider_incomplete !== 'boolean') invalid()
  if (typeof r.outcome !== 'string' || !['ready', emptyOutcome, 'outside_coverage', 'points_too_close'].includes(r.outcome)) invalid()
  if (!Array.isArray(r.alternatives) || r.alternatives.length > limit) invalid()
  if (r.outcome === 'ready' ? r.alternatives.length === 0 : r.alternatives.length !== 0) invalid()
  return r.alternatives
}

const sectionKeys = ['pattern_id', 'route_code', 'direction', 'operator', 'boarding', 'alighting', 'operational_validity']
function readSection(value: Record<string, unknown>) {
  const entry = catalog.routes.find(e => e.id === value.pattern_id)
  if (!entry || value.route_code !== entry.route_code || value.direction !== entry.direction
    || value.operator !== entry.operator || value.operational_validity !== 'unverified') invalid()
  const boarding = suggested(value.boarding)
  const alighting = suggested(value.alighting)
  const b = boarding.position
  const a = alighting.position
  if (a.distance_m <= b.distance_m || a.segment_index < b.segment_index
    || (a.segment_index === b.segment_index && a.fraction <= b.fraction)) invalid()
  return { entry, boarding, alighting }
}

function readLeg(value: unknown, kind: 'walk' | 'bus') {
  const leg = obj(value, ['kind', 'distance_m', 'geometry', 'provenance'])
  const geometry = obj(leg.geometry, ['type', 'coordinates'])
  if (leg.kind !== kind || geometry.type !== 'LineString') invalid()
  const coordinates = geometry.coordinates
  if (!Array.isArray(coordinates) || coordinates.length < 2) invalid()
  for (const c of coordinates) {
    if (!Array.isArray(c) || c.length !== 2) invalid()
    num(c[0], -180, 180)
    num(c[1], -90, 90)
  }
  return { coordinates, distance: leg.distance_m, provenance: leg.provenance }
}

function validateWalk(value: unknown, start: Point, end: Point, max: number, startTolerance = 0.12, endTolerance = 0.12) {
  const { coordinates, distance, provenance } = readLeg(value, 'walk')
  text(obj(provenance, ['provider']).provider)
  num(distance, 0, max)
  same(coordinates[0], start, startTolerance)
  same(coordinates.at(-1), end, endTolerance)
}

function validateBus(value: unknown, { entry, boarding, alighting }: ReturnType<typeof readSection>) {
  const { coordinates, distance, provenance } = readLeg(value, 'bus')
  const meta = obj(provenance, ['pattern_id', 'source_sha256', 'geometry_sha256'])
  if (meta.pattern_id !== entry.id || meta.source_sha256 !== entry.source.sha256
    || meta.geometry_sha256 !== entry.geometry?.sha256) invalid()
  const busDistance = num(distance, 25)
  same(coordinates[0], boarding.position.point)
  same(coordinates.at(-1), alighting.position.point)
  return busDistance
}

function validateDirect(value: unknown, query: DirectQuery, seenPatterns: Set<string>) {
  const a = obj(value, ['id', 'legs', ...sectionKeys])
  const id = text(a.id)
  const section = readSection(a)
  if (seenPatterns.has(section.entry.id) || !Array.isArray(a.legs) || a.legs.length !== 3) invalid()
  seenPatterns.add(section.entry.id)
  validateWalk(a.legs[0], query.origin, section.boarding.walking_endpoint, query.max_walk_m, 15)
  validateBus(a.legs[1], section)
  validateWalk(a.legs[2], section.alighting.walking_endpoint, query.destination, query.max_walk_m, 0.12, 15)
  return id
}

function validateTransferBus(value: unknown, section: ReturnType<typeof readSection>) {
  const busDistance = validateBus(value, section)
  const start = section.boarding.position
  const end = section.alighting.position
  if (end.segment_index + end.fraction <= start.segment_index + start.fraction
    || Math.abs(busDistance - (end.distance_m - start.distance_m)) > 1e-6) invalid()
  for (const stop of [section.boarding, section.alighting]) {
    const gap = same([stop.walking_endpoint.lon, stop.walking_endpoint.lat], stop.position.point, 15)
    if (Math.abs(gap - stop.gap_m) > 1e-6) invalid()
  }
}

function validateTransfer(value: unknown, query: DirectQuery) {
  const a = obj(value, ['kind', 'id', 'first', 'second', 'legs'])
  const id = text(a.id)
  const first = readSection(obj(a.first, sectionKeys))
  const second = readSection(obj(a.second, sectionKeys))
  if (first.entry.route_code === second.entry.route_code || !Array.isArray(a.legs) || a.legs.length !== 5) invalid()
  validateWalk(a.legs[0], query.origin, first.boarding.walking_endpoint, query.max_walk_m, 15)
  validateTransferBus(a.legs[1], first)
  validateWalk(a.legs[2], first.alighting.walking_endpoint, second.boarding.walking_endpoint, 300)
  validateTransferBus(a.legs[3], second)
  validateWalk(a.legs[4], second.alighting.walking_endpoint, query.destination, query.max_walk_m, 0.12, 15)
  return id
}

export function parsePlanResult(input: unknown, query: DirectQuery): PlanResult {
  const seenPatterns = new Set<string>()
  for (const value of resultAlternatives(input, 'no_direct', directResultLimit)) validateDirect(value, query, seenPatterns)
  return input as PlanResult
}

export function parseJourneyOptions(input: unknown, query: DirectQuery): JourneyOptionsResult {
  const seenPatterns = new Set<string>()
  const seenIds = new Set<string>()
  let transfers = 0
  for (const value of resultAlternatives(input, 'no_journey', directOptionLimit + transferOptionLimit)) {
    const option = obj(value, ['kind', 'journey', 'id', 'first', 'second', 'legs'])
    let id: string
    if (option.kind === 'direct') {
      if (seenPatterns.size >= directOptionLimit) invalid()
      id = validateDirect(obj(value, ['kind', 'journey']).journey, query, seenPatterns)
    } else if (option.kind === 'transfer') {
      transfers += 1
      if (transfers > transferOptionLimit) invalid()
      id = validateTransfer(value, query)
    } else {
      invalid()
    }
    if (seenIds.has(id)) invalid()
    seenIds.add(id)
  }
  return input as JourneyOptionsResult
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
    if (response.status === 429) {
      const service = path.startsWith('journeys/') ? 'El servicio de caminatas' : 'El servicio de búsqueda de lugares'
      throw new PlannerError(`${service} alcanzó su límite de solicitudes. Intenta más tarde.`)
    }
    if (!response.ok) {
      throw new PlannerError(response.status === 422 ? 'Entrada inválida.' : response.status === 504 ? 'La búsqueda agotó el plazo.' : 'Proveedor no disponible. Intenta de nuevo; el explorador sigue disponible.')
    }
    return await response.json()
  } catch (error) {
    if (signal.aborted || (error instanceof Error && (error.name === 'AbortError' || error instanceof PlannerError))) throw error
    throw new PlannerError('No se pudo conectar con el planificador. El explorador sigue disponible.')
  }
}
export async function searchPlaces(query: string, signal: AbortSignal): Promise<PlacesResult> {
  const text = query.trim()
  if (text.length < 3 || text.length > 120) throw new PlannerError('Escribe entre 3 y 120 caracteres.')
  try {
    const searchSignal = AbortSignal.any([signal, AbortSignal.timeout(10000)])
    return parsePlacesResult(await post('places/search', {query: text}, searchSignal))
  } catch (error) {
    if (signal.aborted || (error instanceof Error && error.name === 'AbortError')) throw error
    const normalized = text.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/\s+/g, ' ')
    const places = localPlaces.filter(({ aliases }) => aliases.some(alias => alias.startsWith(normalized)))
      .map(({ place }) => place)
    if (places.length) return {schema_version: 1, places}
    throw new PlannerError('No pudimos buscar este lugar. Escríbelo de nuevo o elige un punto con «En el mapa».')
  }
}

// Public landmarks verified against the provider; these points are not bus stops.
const localPlaces = [
  {aliases: ['exito', 'exito duitama'], place: {id: 'local-exito', label: 'Éxito · Duitama', point: {lat: 5.82612, lon: -73.033309}}},
  {aliases: ['nuevo terminal', 'nuevo terminal duitama', 'terminal de transportes de duitama'], place: {id: 'local-terminal', label: 'Terminal de Transportes de Duitama', point: {lat: 5.807598, lon: -73.032161}}},
]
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
function validateQuery(query: DirectQuery) {
  point(query.origin)
  point(query.destination)
  if (![300, 500, 800].includes(query.max_walk_m)) invalid()
}

export async function planDirect(query: DirectQuery, signal: AbortSignal): Promise<PlanResult> {
  validateQuery(query)
  return parsePlanResult(await post('journeys/direct', query, signal), query)
}

export async function planJourneyOptions(query: DirectQuery, signal: AbortSignal): Promise<JourneyOptionsResult> {
  validateQuery(query)
  return parseJourneyOptions(await post('journeys/options', query, signal), query)
}
