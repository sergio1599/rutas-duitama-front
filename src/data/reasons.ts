import { messages } from '../i18n'

export const reasonLabel = (code: string): string => {
  const { reasons, reasonFallback } = messages()
  return Object.hasOwn(reasons, code) ? reasons[code] : reasonFallback(code.replaceAll('_', ' '))
}
