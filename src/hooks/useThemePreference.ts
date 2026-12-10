import { useEffect, useState, useSyncExternalStore } from 'react'

const storageKey = 'rutas-duitama-theme'
const query = '(prefers-color-scheme: dark)'

export type ThemePreference = 'system' | 'light' | 'dark'

// Header background (--surface in styles.css). Browsers paint the status bar with
// theme-color; matching the header keeps the top of the screen one continuous band.
export const headerColors = { light: '#ffffff', dark: '#141e2f' } as const

function readPreference(): ThemePreference {
  try {
    const saved = localStorage.getItem(storageKey)
    return saved === 'light' || saved === 'dark' ? saved : 'system'
  } catch {
    return 'system'
  }
}

function subscribe(callback: () => void) {
  const media = window.matchMedia?.(query)
  media?.addEventListener('change', callback)
  return () => media?.removeEventListener('change', callback)
}

function readSystem() {
  return window.matchMedia?.(query).matches ?? false
}

export function useThemePreference() {
  const [preference, setPreference] = useState(readPreference)
  const darkSystem = useSyncExternalStore(subscribe, readSystem)
  const appearance: 'light' | 'dark' = (preference === 'system' ? darkSystem : preference === 'dark') ? 'dark' : 'light'

  useEffect(() => {
    document.documentElement.dataset.theme = appearance
    // Follow the theme chosen in the app, which may differ from the system scheme.
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach(meta => {
      meta.removeAttribute('media')
      meta.content = headerColors[appearance]
    })
  }, [appearance])

  function choosePreference(next: ThemePreference) {
    setPreference(next)
    try {
      localStorage.setItem(storageKey, next)
    } catch {
      // The selected appearance still applies when storage is unavailable.
    }
  }

  return { appearance, preference, choosePreference }
}
