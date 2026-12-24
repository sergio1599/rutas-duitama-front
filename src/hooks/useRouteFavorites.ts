import { useState } from 'react'

const storageKey = 'rutas-duitama-favorite-routes'

function readFavorites(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

export function useRouteFavorites() {
  const [favorites, setFavorites] = useState(readFavorites)

  function toggle(id: string) {
    const next = favorites.includes(id) ? favorites.filter(item => item !== id) : [...favorites, id]
    setFavorites(next)
    try { localStorage.setItem(storageKey, JSON.stringify(next)) } catch { /* Keep the in-session list if storage is disabled. */ }
  }

  return { favorites, toggle }
}
