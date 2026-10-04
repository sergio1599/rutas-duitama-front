const labels: Record<string, string> = {
  missing_order_evidence: 'Falta evidencia histórica del orden y orientación de los segmentos.',
  source_unreadable: 'No se pudo leer el archivo de origen.',
  source_invalid: 'El archivo de origen no tiene una estructura compatible.',
  source_timestamp_invalid: 'La fecha declarada del origen no es válida.',
  source_license_invalid: 'La licencia declarada del origen está vacía o no es válida.',
  evidence_invalid: 'La evidencia histórica no es compatible.',
  evidence_incompatible: 'La evidencia no corresponde a este origen.',
  evidence_ambiguous: 'La evidencia permite más de un recorrido.',
  geometry_disconnected: 'Los segmentos documentados no forman un recorrido continuo.',
}
export const reasonLabel = (code: string): string => Object.hasOwn(labels, code) ? labels[code] : `Motivo de revisión: ${code.replaceAll('_', ' ')}.`
