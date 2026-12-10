import { useSyncExternalStore } from 'react'
import { en } from './messages/en.ts'
import { es } from './messages/es.ts'
import type { Messages } from './messages/es.ts'
import { fr } from './messages/fr.ts'
import { pt } from './messages/pt.ts'

export type { Messages }
export type Lang = 'es' | 'en' | 'fr' | 'pt'

/** Picker order. `native` is each language's own name, so a visitor recognises theirs. */
export const languages: readonly { code: Lang; short: string; native: string; locale: string }[] = [
  { code: 'en', short: 'EN', native: 'English', locale: 'en-US' },
  { code: 'es', short: 'ES', native: 'Español', locale: 'es-CO' },
  { code: 'fr', short: 'FR', native: 'Français', locale: 'fr-FR' },
  { code: 'pt', short: 'PT', native: 'Português', locale: 'pt-BR' },
]

const dictionaries: Record<Lang, Messages> = { es, en, fr, pt }
const storageKey = 'rutas-duitama-language'
const isLang = (value: unknown): value is Lang => typeof value === 'string' && Object.hasOwn(dictionaries, value)

function detect(): Lang {
  try {
    const saved = localStorage.getItem(storageKey)
    if (isLang(saved)) return saved
  } catch {
    // Storage may be unavailable; fall back to the browser languages.
  }
  const preferred = typeof navigator === 'undefined' ? [] : navigator.languages ?? [navigator.language]
  for (const tag of preferred) {
    const primary = tag?.split('-')[0].toLowerCase()
    if (isLang(primary)) return primary
  }
  return 'es'
}

let current: Lang = detect()
const listeners = new Set<() => void>()

function apply() {
  if (typeof document !== 'undefined') document.documentElement.lang = current
}
apply()

export function getLang(): Lang {
  return current
}

export function setLang(next: Lang): void {
  if (!isLang(next)) return
  try {
    localStorage.setItem(storageKey, next)
  } catch {
    // The chosen language still applies when storage is unavailable.
  }
  if (next === current) return
  current = next
  apply()
  listeners.forEach(listener => listener())
}

/** Messages in the active language, for code outside React (errors, labels stored in state). */
export function messages(): Messages {
  return dictionaries[current]
}

export function localeOf(lang: Lang = current): string {
  return languages.find(item => item.code === lang)!.locale
}

/** Distances: metres below 1 km, otherwise km with one decimal in the language's format. */
export function formatDistance(meters: number, lang: Lang = current): string {
  if (meters < 1000) return `${Math.round(meters)} m`
  const km = new Intl.NumberFormat(localeOf(lang), { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false }).format(meters / 1000)
  return `${km} km`
}

/** "Febrero de 2026" from "2026-02", capitalised as a standalone label. */
export function formatMonth(yearMonth: string, lang: Lang = current): string {
  const label = new Intl.DateTimeFormat(localeOf(lang), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${yearMonth}-01T00:00:00Z`))
  return label.charAt(0).toLocaleUpperCase(localeOf(lang)) + label.slice(1)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useI18n(): { lang: Lang; t: Messages; setLang: (lang: Lang) => void } {
  const lang = useSyncExternalStore(subscribe, getLang, getLang)
  return { lang, t: dictionaries[lang], setLang }
}
