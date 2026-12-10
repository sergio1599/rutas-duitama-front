import type { CatalogEntry, HistoricalCatalog } from './types'
import { messages } from '../i18n/index.ts'

export class RouteDataError extends Error { override name = 'RouteDataError' }
export type CatalogManifest = { schema_version: 1; backend: { repository: string; commit: string }; catalog_sha256: string }
export const BACKEND = { repository: 'https://github.com/sergio1599/rutas-duitama-back', commit: 'c15f5332add179be9921079f04b0d8975d97fcf8' }
const SOURCE = { repository: 'https://github.com/jhergon/jhergon.github.io', commit: '3c09710127d387425898de578a0a91134b2f221e' }
const sha256 = (value: unknown): value is string => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)

export function record(value: unknown, context: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RouteDataError(`Datos incompatibles: ${context}`)
  return value as Record<string, unknown>
}
export function isoTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return false
  const milliseconds = Date.parse(value)
  return Number.isFinite(milliseconds) && new Date(milliseconds).toISOString() === value.replace(/(?<!\.\d{3})Z$/, '.000Z')
}
const nullableText = (value: unknown) => value === null || (typeof value === 'string' && value.trim().length > 0)

export function parseCatalog(input: unknown): HistoricalCatalog {
  const data = record(input, 'catálogo')
  const source = record(data.source, 'origen del catálogo')
  if (data.schema_version !== 1 || source.repository !== SOURCE.repository || source.commit !== SOURCE.commit || !Array.isArray(data.routes)) {
    throw new RouteDataError('Catálogo: versión u origen incompatible')
  }
  const ids = new Set<string>()
  const routes = data.routes.map((value: unknown): CatalogEntry => {
    const entry = record(value, 'sentido del catálogo')
    const origin = record(entry.source, `${entry.id}: origen`)
    if (typeof entry.route_code !== 'string' || !/^[A-Z]+[1-9]\d*$/.test(entry.route_code) ||
        (entry.direction !== 1 && entry.direction !== 2) || entry.id !== `${entry.route_code}-${entry.direction}` ||
        typeof entry.id !== 'string' || ids.has(entry.id)) throw new RouteDataError('Catálogo: identidad duplicada o incompatible')
    ids.add(entry.id)
    if ((entry.status !== 'candidate' && entry.status !== 'needs_review') || entry.operational_validity !== 'unverified' ||
        ![entry.from, entry.to, entry.operator].every(nullableText) || !Array.isArray(entry.reasons) ||
        !entry.reasons.every((reason: unknown) => typeof reason === 'string' && /^[a-z][a-z0-9_]*$/.test(reason))) {
      throw new RouteDataError(`${entry.id}: metadatos o estado incompatibles`)
    }
    if (origin.name !== `${entry.id}.geojson` ||
        !(sha256(origin.sha256) || (origin.sha256 === null && entry.status === 'needs_review' && entry.reasons.includes('source_unreadable'))) ||
        !(origin.timestamp === null || isoTimestamp(origin.timestamp)) || !nullableText(origin.license)) {
      throw new RouteDataError(`${entry.id}: procedencia incompatible`)
    }
    if (entry.status === 'candidate') {
      const geometry = record(entry.geometry, `${entry.id}: geometría`)
      if (geometry.file !== `${entry.id}-candidate.geojson` || !sha256(geometry.sha256) ||
          !sha256(origin.sha256) || entry.reasons.length !== 0) {
        throw new RouteDataError(`${entry.id}: candidato incompatible`)
      }
    } else if (entry.geometry !== null || entry.reasons.length === 0) throw new RouteDataError(`${entry.id}: pendiente con geometría o sin motivo`)
    return entry as CatalogEntry
  })
  routes.sort((left, right) => left.route_code.localeCompare(right.route_code, 'en', { numeric: true }) || left.direction - right.direction)
  return { schema_version: 1, source: { repository: source.repository as string, commit: source.commit as string }, routes }
}
export function parseManifest(input: unknown): CatalogManifest {
  const data = record(input, 'manifiesto')
  const backend = record(data.backend, 'backend del manifiesto')
  if (data.schema_version !== 1 || backend.repository !== BACKEND.repository || backend.commit !== BACKEND.commit || !sha256(data.catalog_sha256)) {
    throw new RouteDataError('Manifiesto: versión, commit o SHA256 incompatible')
  }
  return data as CatalogManifest
}
export const routeCodes = (catalog: HistoricalCatalog): string[] => [...new Set(catalog.routes.map(entry => entry.route_code))]
export const initialRoute = (catalog: HistoricalCatalog): CatalogEntry | null => catalog.routes.find(entry => entry.id === 'A3-1') ?? catalog.routes[0] ?? null
export const sourceLabel = (value: string | null): string => value ?? messages().catalog.undocumented
export type LoadOptions = { baseUrl?: string; signal?: AbortSignal; fetchImpl?: typeof fetch }
export function dataUrl(file: string, baseUrl = import.meta.env.BASE_URL): string {
  return `${baseUrl.replace(/\/?$/, '/')}data/catalog/${file}`
}
export async function checkedJson(response: Response, context: string): Promise<unknown> {
  try { return await response.json() } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error
    throw new RouteDataError(`${context}: el archivo no contiene JSON válido`)
  }
}
export async function verifyHash(bytes: ArrayBuffer, expected: string, context: string): Promise<void> {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))
  const actual = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
  if (actual !== expected) throw new RouteDataError(`${context}: SHA256 no coincide`)
}
export async function loadCatalog(options: LoadOptions = {}): Promise<HistoricalCatalog> {
  const get = async (file: string) => {
    const response = await (options.fetchImpl ?? fetch)(dataUrl(file, options.baseUrl), { signal: options.signal })
    if (!response.ok) throw new RouteDataError(`Catálogo: no se pudo cargar ${file} (HTTP ${response.status})`)
    return response
  }
  const manifest = parseManifest(await checkedJson(await get('manifest.json'), 'Manifiesto'))
  const response = await get('catalog.json')
  const bytes = await response.arrayBuffer()
  await verifyHash(bytes, manifest.catalog_sha256, 'Catálogo')
  let input: unknown
  try { input = JSON.parse(new TextDecoder().decode(bytes)) } catch { throw new RouteDataError('Catálogo: el archivo no contiene JSON válido') }
  return parseCatalog(input)
}
