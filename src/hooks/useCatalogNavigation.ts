import { useEffect, useState } from 'react'

type CatalogNavigation = { mode: 'explore' | 'plan'; selectedId: string | null }

function readLocation(): CatalogNavigation {
  const params = new URLSearchParams(location.search)
  const selectedId = params.get('ruta')
  return { mode: selectedId || params.has('rutas') ? 'explore' : 'plan', selectedId }
}

export function useCatalogNavigation() {
  const [navigation, setNavigation] = useState(readLocation)
  useEffect(() => {
    const restore = () => setNavigation(readLocation())
    window.addEventListener('popstate', restore)
    return () => window.removeEventListener('popstate', restore)
  }, [])

  function navigate(mode: CatalogNavigation['mode'], selectedId = navigation.selectedId) {
    const url = new URL(location.href)
    url.searchParams.delete('rutas')
    url.searchParams.delete('ruta')
    if (mode === 'explore') {
      if (selectedId) url.searchParams.set('ruta', selectedId)
      else url.searchParams.set('rutas', '')
    }
    if (url.href !== location.href) history.pushState(null, '', url)
    setNavigation({ mode, selectedId })
  }

  return { ...navigation, navigate }
}
