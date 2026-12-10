import type { Messages } from '../i18n/messages/es'

type RouteDocument = {
  routeCodes: readonly string[]
  /** YYYY-MM; shown as a localised month. */
  date: string
  /** Key of the translated summary. Titles stay in the document's own language. */
  summary: keyof Messages['documents']
  title: string
  href: string
}

const documents: readonly RouteDocument[] = [
  {
    routeCodes: ['B7'],
    date: '2026-02',
    summary: 'uptcB7',
    title: 'UPTC · Comunicado 015',
    href: 'https://www.uptc.edu.co/sitio/pdflink/en/d6a236ad-4558-4628-b211-bcc7cff695b5/Estudiantes-de-la-UPTC-Duitama-obtendran-tarifa-preferencial-para-desplazarse-al-Centro-Regional-Universitario.pdf#page=1',
  },
  {
    routeCodes: ['B7'],
    date: '2026-09',
    summary: 'mintransporteB7',
    title: 'Ministerio de Transporte · Resolución 20263040037285 (pp. 5 y 16–17)',
    href: 'https://mintransporte.gov.co/info/mintransporte/media/anexos/qpFDnBSd.pdf#page=5',
  },
  {
    routeCodes: ['A5'],
    date: '2025-05',
    summary: 'concejoA5',
    title: 'Concejo de Duitama · Acta 036 (p. 16)',
    href: 'https://www.concejomunicipaldeduitama.gov.co/wp-content/uploads/2025/06/Acta-N%C2%B0-036-2025.pdf#page=16',
  },
  {
    routeCodes: ['A7', 'A12', 'C5', 'C8'],
    date: '2024-05',
    summary: 'transito2024',
    title: 'Oficio de la Secretaría de Tránsito reproducido en una sentencia de tutela (pp. 6–8)',
    href: 'https://publicacionesprocesales.ramajudicial.gov.co/documents/6098902/7631478/Sentencia%2BTutela%2B15238-40-88-004-2024-00037-00%2B%281%29.pdf/8659b89a-6577-df5a-b32c-839303be0ecd?t=1717019090173#page=6',
  },
  {
    routeCodes: ['A10', 'C1', 'C3'],
    date: '2017-05',
    summary: 'mintransporte2017',
    title: 'Ministerio de Transporte · Resolución 0001594 (pp. 6–8)',
    href: 'https://www.paipa-boyaca.gov.co/Transparencia/Normatividad/RESOLUCI%C3%93N%20MINTRANSPORTE%20N%C2%B00001594%20Mayo%2025%20de%202017.pdf#page=6',
  },
]

export function documentsForRoute(routeCode: string): RouteDocument[] {
  return documents.filter(document => document.routeCodes.includes(routeCode))
}
