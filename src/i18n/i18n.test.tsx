import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LanguageSwitcher } from '../components/LanguageSwitcher'
import { formatDistance, formatMonth, getLang, messages, setLang } from '.'
import { en } from './messages/en'
import { es } from './messages/es'
import { fr } from './messages/fr'
import { pt } from './messages/pt'

function keys(value: object, prefix = ''): string[] {
  return Object.entries(value).flatMap(([key, item]) =>
    item && typeof item === 'object' ? keys(item, `${prefix}${key}.`) : [`${prefix}${key}`])
}

describe('dictionaries', () => {
  it.each([['en', en], ['fr', fr], ['pt', pt]])('%s covers every Spanish key', (_, dictionary) => {
    expect(keys(dictionary).sort()).toEqual(keys(es).sort())
  })
})

describe('language store', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('switches messages, persists the choice and updates the document language', () => {
    setLang('fr')
    expect(getLang()).toBe('fr')
    expect(messages().app.plan).toBe('Planifier un trajet')
    expect(document.documentElement.lang).toBe('fr')
    expect(localStorage.getItem('rutas-duitama-language')).toBe('fr')
  })

  it('formats distances and months for each language', () => {
    expect(formatDistance(1530, 'es')).toBe('1,5 km')
    expect(formatDistance(1530, 'en')).toBe('1.5 km')
    expect(formatDistance(420.4, 'pt')).toBe('420 m')
    expect(formatMonth('2026-02', 'es')).toBe('Febrero de 2026')
    expect(formatMonth('2026-02', 'en')).toBe('February 2026')
  })

  it('detects a stored choice first, then the browser language, then Spanish', async () => {
    vi.resetModules()
    vi.stubGlobal('navigator', { languages: ['pt-BR', 'en-US'], language: 'pt-BR' })
    expect((await import('.')).getLang()).toBe('pt')

    vi.resetModules()
    vi.stubGlobal('navigator', { languages: ['de-DE'], language: 'de-DE' })
    expect((await import('.')).getLang()).toBe('es')

    vi.resetModules()
    localStorage.setItem('rutas-duitama-language', 'en')
    expect((await import('.')).getLang()).toBe('en')
  })
})

describe('LanguageSwitcher', () => {
  it('shows the active code and changes language from the menu', () => {
    render(<LanguageSwitcher />)
    const trigger = screen.getByRole('button', { name: 'Idioma: Español' })
    expect(trigger).toHaveTextContent('ES')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(trigger)
    const menu = screen.getByRole('menu', { name: 'Idioma' })
    expect(menu).toBeVisible()
    expect(screen.getByRole('menuitemradio', { name: 'Español' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getAllByRole('menuitemradio').map(item => item.textContent)).toEqual(['EN', 'ES', 'FR', 'PT'])

    fireEvent.click(screen.getByRole('menuitemradio', { name: 'English' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Language: English' })).toHaveTextContent('EN')
    expect(screen.getByRole('button', { name: 'Language: English' })).toHaveFocus()
  })

  it('closes with Escape and returns focus to the trigger', () => {
    render(<LanguageSwitcher />)
    const trigger = screen.getByRole('button', { name: 'Idioma: Español' })
    fireEvent.click(trigger)
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(trigger).toHaveFocus()
    expect(getLang()).toBe('es')
  })
})
