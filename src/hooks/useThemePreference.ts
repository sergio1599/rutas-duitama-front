import { useEffect, useState, useSyncExternalStore } from 'react'

const storageKey = 'rutas-duitama-theme'
const query = '(prefers-color-scheme: dark)'

export type ThemePreference = 'system' | 'light' | 'dark'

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
