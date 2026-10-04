import { expect, it } from 'vitest'
import { reasonLabel } from './reasons'

it.each([
  ['constructor', 'Motivo de revisión: constructor.'],
  ['toString', 'Motivo de revisión: toString.'],
  ['hasOwnProperty', 'Motivo de revisión: hasOwnProperty.'],
  ['__proto__', 'Motivo de revisión:   proto  .'],
])('renders a readable fallback for inherited key %s', (code, expected) => {
  expect(reasonLabel(code)).toBe(expected)
})
