import type { RouteId } from './types'

export const ROUTES: Record<RouteId, {
  from: string
  to: string
  operator: string
  filename: string
  sourceSha256: string
}> = {
  'A3-1': {
    from: 'Cerro Pino', to: 'San Luis', operator: 'Tundama',
    filename: 'A3-1-candidate.geojson',
    sourceSha256: '966c1b5d32a0963cd01659c3d645aa0d24c5286425411985e0af7fd67c38893b',
  },
  'A3-2': {
    from: 'San Luis', to: 'Cerro Pino', operator: 'Tundama',
    filename: 'A3-2-candidate.geojson',
    sourceSha256: '682224785c8e89c419a29c4dcc47b4e39fd1aece1c324e8c098c09134f605250',
  },
}
