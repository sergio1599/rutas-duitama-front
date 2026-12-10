import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { useThemePreference } from './useThemePreference'

// Mirrors index.html: one theme-color per system scheme.
beforeEach(() => {
  document.head.insertAdjacentHTML('beforeend', `
    <meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
    <meta name="theme-color" content="#141e2f" media="(prefers-color-scheme: dark)">`)
})
afterEach(() => {
  document.head.querySelectorAll('meta[name="theme-color"]').forEach(meta => meta.remove())
  localStorage.clear()
})

const themeColors = () => [...document.head.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')]
  .map(meta => ({ content: meta.content, media: meta.getAttribute('media') }))

it('paints the status bar with the header colour of the theme chosen in the app, not the system one', () => {
  const { result } = renderHook(() => useThemePreference())
  act(() => result.current.choosePreference('dark'))
  expect(themeColors()).toEqual([{ content: '#141e2f', media: null }, { content: '#141e2f', media: null }])
  act(() => result.current.choosePreference('light'))
  expect(themeColors()).toEqual([{ content: '#ffffff', media: null }, { content: '#ffffff', media: null }])
})
