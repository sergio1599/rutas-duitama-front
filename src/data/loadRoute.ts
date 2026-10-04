import { dataUrl, isoTimestamp, record, RouteDataError, sourceLabel, verifyHash } from './catalog.ts'
import type { CatalogEntry, HistoricalRoute, LatLng } from './types'
import type { LoadOptions } from './catalog'
export { RouteDataError } from './catalog.ts'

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

function metadata(value: unknown, entry: CatalogEntry) {
  const id = entry.id
  const data = record(value, `${id}: procedencia`)
  if (data.status !== 'candidate' || data.historical_candidate !== true || data.operational_validity !== 'unverified') {
    throw new RouteDataError(`${id}: el recorrido no es un candidato histórico sin verificar`)
  }
  if (data.route_id !== id || data.route_code !== entry.route_code || data.direction !== entry.direction ||
      data.source_name !== `${id}.geojson` || data.source_sha256 !== entry.source.sha256) {
    throw new RouteDataError(`${id}: el origen corresponde a otra ruta`)
  }
  if (!(data.source_timestamp === null || isoTimestamp(data.source_timestamp)) || data.source_timestamp !== entry.source.timestamp ||
      !(data.license === null || (typeof data.license === 'string' && data.license.trim())) || data.license !== entry.source.license) {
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
      sourceSha256: entry.source.sha256,
      license: data.license,
      sourceRef: evidence.source_ref as string,
    },
    evidence,
  }
}

export function parseCandidate(input: unknown, entry: CatalogEntry): HistoricalRoute {
  const id = entry.id
  if (entry.status !== 'candidate' || !entry.geometry) throw new RouteDataError(`${id}: sentido pendiente de revisión`)
  const collection = record(input, `${id}: colección`)
  if (collection.type !== 'FeatureCollection' || !Array.isArray(collection.features) || collection.features.length !== 1) {
    throw new RouteDataError(`${id}: se requiere exactamente un recorrido`)
  }
  const feature = record(collection.features[0], `${id}: recorrido`)
  if (feature.type !== 'Feature') throw new RouteDataError(`${id}: entidad GeoJSON inválida`)
  const provenance = metadata(collection.provenance, entry)
  const properties = metadata(feature.properties, entry)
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
  const from = sourceLabel(entry.from), to = sourceLabel(entry.to), operator = sourceLabel(entry.operator)
  return { id, from, to, operator, positions, ...provenance.source, operationalValidity: 'unverified' }
}

export async function loadRoute(entry: CatalogEntry, options: LoadOptions = {}): Promise<HistoricalRoute> {
  const id = entry.id
  if (entry.status !== 'candidate' || !entry.geometry || entry.geometry.file !== `${id}-candidate.geojson` || !/^[A-Z]+[1-9]\d*-[12]$/.test(id)) {
    throw new RouteDataError(`${id}: no hay geometría utilizable`)
  }
  const response = await (options.fetchImpl ?? fetch)(dataUrl(entry.geometry.file, options.baseUrl), { signal: options.signal })
  if (!response.ok) throw new RouteDataError(`${id}: no se pudo cargar el recorrido (HTTP ${response.status})`)
  const bytes = await response.arrayBuffer()
  await verifyHash(bytes, entry.geometry.sha256, id)
  let input: unknown
  try { input = JSON.parse(new TextDecoder().decode(bytes)) } catch {
    throw new RouteDataError(`${id}: el archivo no contiene JSON válido`)
  }
  return parseCandidate(input, entry)
}
