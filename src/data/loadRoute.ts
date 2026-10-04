import { ROUTES } from './routes'
import type { HistoricalRoute, LatLng, RouteId } from './types'

export class RouteDataError extends Error {
  override name = 'RouteDataError'
}

function record(value: unknown, context: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new RouteDataError(`Datos incompatibles: ${context}`)
  }
  return value as Record<string, unknown>
}

function isoTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return false
  const milliseconds = Date.parse(value)
  return Number.isFinite(milliseconds) && new Date(milliseconds).toISOString() === value.replace(/(?<!\.\d{3})Z$/, '.000Z')
}

function sameEvidence(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length &&
      left.every((value: unknown, index) => sameEvidence(value, right[index]))
  }
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false
  const leftFields = left as Record<string, unknown>
  const rightFields = right as Record<string, unknown>
  const keys = Object.keys(leftFields)
  return keys.length === Object.keys(rightFields).length &&
    keys.every((key) => Object.hasOwn(rightFields, key) && sameEvidence(leftFields[key], rightFields[key]))
}

function metadata(value: unknown, id: RouteId) {
  const data = record(value, `${id}: procedencia`)
  if (data.status !== 'candidate' || data.historical_candidate !== true || data.operational_validity !== 'unverified') {
    throw new RouteDataError(`${id}: el recorrido no es un candidato histórico sin verificar`)
  }
  if (data.source_name !== `${id}.geojson` || data.source_sha256 !== ROUTES[id].sourceSha256) {
    throw new RouteDataError(`${id}: el origen corresponde a otra ruta`)
  }
  if (!isoTimestamp(data.source_timestamp) || typeof data.license !== 'string' || !data.license.trim()) {
    throw new RouteDataError(`${id}: fecha o licencia del origen inválida`)
  }
  const evidence = record(data.evidence, `${id}: evidencia`)
  let sourceUrl: URL
  try {
    if (typeof evidence.source_ref !== 'string') throw new Error()
    sourceUrl = new URL(evidence.source_ref)
  } catch {
    throw new RouteDataError(`${id}: referencia de evidencia inválida`)
  }
  if (sourceUrl.protocol !== 'https:' || sourceUrl.username || sourceUrl.password || evidence.source_sha256 !== data.source_sha256) {
    throw new RouteDataError(`${id}: referencia o hash de evidencia incompatible`)
  }
  if (record(evidence.provenance, `${id}: procedencia de evidencia`).operational_validity !== 'unverified' ||
      record(evidence.metadata, `${id}: metadatos de evidencia`).operational_validity !== 'unverified') {
    throw new RouteDataError(`${id}: evidencia con vigencia incompatible`)
  }
  return {
    source: {
      sourceTimestamp: data.source_timestamp,
      sourceSha256: ROUTES[id].sourceSha256,
      license: data.license,
      sourceRef: evidence.source_ref as string,
    },
    evidence,
  }
}

export function parseCandidate(input: unknown, id: RouteId): HistoricalRoute {
  const collection = record(input, `${id}: colección`)
  if (collection.type !== 'FeatureCollection' || !Array.isArray(collection.features) || collection.features.length !== 1) {
    throw new RouteDataError(`${id}: se requiere exactamente un recorrido`)
  }
  const feature = record(collection.features[0], `${id}: recorrido`)
  if (feature.type !== 'Feature') throw new RouteDataError(`${id}: entidad GeoJSON inválida`)
  const provenance = metadata(collection.provenance, id)
  const properties = metadata(feature.properties, id)
  if (Object.entries(provenance.source).some(([field, value]) => properties.source[field as keyof typeof properties.source] !== value) ||
      !sameEvidence(provenance.evidence, properties.evidence)) {
    throw new RouteDataError(`${id}: procedencia y propiedades incompatibles`)
  }
  const geometry = record(feature.geometry, `${id}: geometría`)
  if (geometry.type !== 'LineString' || !Array.isArray(geometry.coordinates) || geometry.coordinates.length < 2) {
    throw new RouteDataError(`${id}: se requiere una línea con al menos dos posiciones`)
  }
  const positions: LatLng[] = geometry.coordinates.map((coordinate: unknown) => {
    if (!Array.isArray(coordinate) || coordinate.length < 2 ||
        !coordinate.every((value: unknown) => typeof value === 'number' && Number.isFinite(value)) ||
        Math.abs(coordinate[0]) > 180 || Math.abs(coordinate[1]) > 90) {
      throw new RouteDataError(`${id}: coordenadas inválidas`)
    }
    return [coordinate[1], coordinate[0]]
  })
  const { from, to, operator } = ROUTES[id]
  return { id, from, to, operator, positions, ...provenance.source, operationalValidity: 'unverified' }
}

export async function loadRoute(id: RouteId, options: {
  baseUrl?: string
  signal?: AbortSignal
  fetchImpl?: typeof fetch
} = {}): Promise<HistoricalRoute> {
  const baseUrl = options.baseUrl ?? import.meta.env.BASE_URL
  const url = `${baseUrl.replace(/\/?$/, '/')}data/a3/${ROUTES[id].filename}`
  const response = await (options.fetchImpl ?? fetch)(url, { signal: options.signal })
  if (!response.ok) throw new RouteDataError(`${id}: no se pudo cargar el recorrido (HTTP ${response.status})`)
  let input: unknown
  try {
    input = await response.json()
  } catch (error) {
    if (options.signal?.aborted || (error instanceof Error && error.name === 'AbortError')) throw error
    throw new RouteDataError(`${id}: el archivo no contiene JSON válido`)
  }
  return parseCandidate(input, id)
}
