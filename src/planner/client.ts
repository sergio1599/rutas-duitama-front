import manifest from '../../public/data/catalog/manifest.json'
import catalog from '../../public/data/catalog/catalog.json'
import type { DirectQuery, PlanResult, PlacesResult, Point, SuggestedPoint } from './types'
export class PlannerError extends Error { override name = 'PlannerError' }
function invalid(): never { throw new PlannerError('Respuesta incompatible del planificador.') }
const obj = (v: unknown): Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : invalid()
const num = (v: unknown, min = 0, max = Infinity): number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : invalid()
const text = (v: unknown): string => typeof v === 'string' && v.trim().length > 0 ? v : invalid()
function point(v: unknown): Point { const p = obj(v); return { lat: num(p.lat, -90, 90), lon: num(p.lon, -180, 180) } }
function same(c: unknown, p: Point, toleranceM = 0.12) {
 if (!Array.isArray(c) || c.length !== 2) invalid()
 const lon = num(c[0], -180, 180), lat = num(c[1], -90, 90), rad = Math.PI / 180
 const h = Math.sin((lat-p.lat)*rad/2)**2 + Math.cos(lat*rad)*Math.cos(p.lat*rad)*Math.sin((lon-p.lon)*rad/2)**2
 if (2*6371008.8*Math.atan2(Math.sqrt(h),Math.sqrt(Math.max(0,1-h))) > toleranceM) invalid()
}
function suggested(v: unknown): SuggestedPoint {
 const s = obj(v), p = obj(s.position)
 if (s.kind !== 'suggested' || s.stopping_validity !== 'unverified' || s.access_validity !== 'unverified' || !Number.isInteger(num(p.segment_index))) invalid()
 num(p.fraction, 0, 1); num(p.distance_m); num(s.gap_m, 0, 15); point(p.point); point(s.walking_endpoint)
 return v as SuggestedPoint
}
export function parsePlanResult(input: unknown, query: DirectQuery): PlanResult {
 const r = obj(input), version = obj(r.catalog)
 if (version.sha256 !== manifest.catalog_sha256 || version.source_commit !== catalog.source.commit) throw new PlannerError('Versión incompatible del catálogo. El explorador histórico sigue disponible.')
 if (r.schema_version !== 1 || r.operational_validity !== 'unverified' || typeof r.search_limited !== 'boolean' || typeof r.provider_incomplete !== 'boolean' || !['ready','no_direct','outside_coverage','points_too_close'].includes(String(r.outcome)) || !Array.isArray(r.alternatives) || r.alternatives.length > 3 || (r.outcome === 'ready' ? r.alternatives.length === 0 : r.alternatives.length !== 0)) invalid()
 const seen = new Set<string>()
 for (const value of r.alternatives) {
  const a = obj(value), id = text(a.pattern_id), entry = catalog.routes.find(e => e.id === id)
  text(a.id); if (!entry || seen.has(id) || a.route_code !== entry.route_code || a.direction !== entry.direction || a.operator !== entry.operator || a.operational_validity !== 'unverified') invalid()
  seen.add(id)
  const b = suggested(a.boarding), d = suggested(a.alighting)
  if (d.position.distance_m <= b.position.distance_m || d.position.segment_index < b.position.segment_index || (d.position.segment_index === b.position.segment_index && d.position.fraction <= b.position.fraction)) invalid()
  if (!Array.isArray(a.legs) || a.legs.length !== 3) invalid()
  const endpoints = [[query.origin,b.walking_endpoint], [b.position.point,d.position.point], [d.walking_endpoint,query.destination]]
  a.legs.forEach((value, i) => {
   const leg = obj(value), geometry = obj(leg.geometry), provenance = obj(leg.provenance)
   if (leg.kind !== (i === 1 ? 'bus' : 'walk') || geometry.type !== 'LineString' || !Array.isArray(geometry.coordinates) || geometry.coordinates.length < 2) invalid()
   num(leg.distance_m, i === 1 ? 25 : 0, i === 1 ? Infinity : query.max_walk_m)
   for (const c of geometry.coordinates) { if (!Array.isArray(c) || c.length !== 2) invalid(); num(c[0],-180,180); num(c[1],-90,90) }
   same(geometry.coordinates[0], endpoints[i][0], i === 0 ? 15 : 0.12); same(geometry.coordinates.at(-1), endpoints[i][1], i === 2 ? 15 : 0.12)
   if (i === 1) { if (provenance.pattern_id !== id || provenance.source_sha256 !== entry!.source.sha256 || provenance.geometry_sha256 !== entry!.geometry?.sha256) invalid() } else text(provenance.provider)
  })
 }
 return input as PlanResult
}
export function parsePlacesResult(input: unknown): PlacesResult {
 const r = obj(input); if (r.schema_version !== 1 || !Array.isArray(r.places) || r.places.length > 5) invalid()
 const seen = new Set<string>(); for (const v of r.places) { const p = obj(v), id = text(p.id); text(p.label); point(p.point); if (seen.has(id)) invalid(); seen.add(id) }
 return input as PlacesResult
}
export function apiUrl(path: string): string {
 try { const base = new URL(import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/'); if (!['http:','https:'].includes(base.protocol) || base.username || base.password) invalid(); base.pathname = base.pathname.replace(/\/?$/, '/'); return new URL(`api/v1/${path}`,base).href } catch { throw new PlannerError('Configuración inválida de la API.') }
}
async function post(path: string, body: unknown, signal: AbortSignal): Promise<unknown> {
 try {
  const r = await fetch(apiUrl(path), {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal})
  if (!r.ok) throw new PlannerError(r.status === 422 ? 'Entrada inválida.' : r.status === 504 ? 'La búsqueda agotó el plazo.' : 'Proveedor no disponible. Intenta de nuevo; el explorador sigue disponible.')
  return await r.json()
 } catch (e) { if (e instanceof Error && (e.name === 'AbortError' || e instanceof PlannerError)) throw e; throw new PlannerError('No se pudo conectar con el planificador. El explorador sigue disponible.') }
}
export async function searchPlaces(query: string, signal: AbortSignal): Promise<PlacesResult> { if (query.trim().length < 3 || query.trim().length > 120) throw new PlannerError('Escribe entre 3 y 120 caracteres.'); return parsePlacesResult(await post('places/search',{query:query.trim()},signal)) }
export async function planDirect(query: DirectQuery, signal: AbortSignal): Promise<PlanResult> { point(query.origin); point(query.destination); if (![300,500,800].includes(query.max_walk_m)) invalid(); return parsePlanResult(await post('journeys/direct',query,signal),query) }
