import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach } from 'vitest'
import { setLang } from '../i18n'

// Leaflet feature detection/layout observers need browser capabilities missing in jsdom.
Object.defineProperty(SVGSVGElement.prototype, 'createSVGRect', { value: () => ({}), configurable: true })
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
}

// Tests assert the Spanish copy; jsdom reports en-US, so pin the language for every test.
beforeEach(() => {
  setLang('es')
  localStorage.removeItem('rutas-duitama-language')
})
afterEach(cleanup)
