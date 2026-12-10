import { messages } from '../i18n'

const operatorNames = {
  A: 'Trans Tundama S.A.',
  B: 'Héroes LTDA',
  C: 'Tures SAS',
}

type RouteOperator = { route_code: string; operator: string | null }

export function operatorFamily({ route_code }: Pick<RouteOperator, 'route_code'>) {
  const family = route_code.charAt(0)
  return /^[ABC]\d+$/.test(route_code) ? family as keyof typeof operatorNames : undefined
}

export function operatorName(route: RouteOperator) {
  const family = operatorFamily(route)
  return family ? operatorNames[family] : route.operator ?? messages().catalog.undocumented
}
