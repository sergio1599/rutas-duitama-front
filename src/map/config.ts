// Attribution is trusted deployment configuration, never GeoJSON content.
const openStreetMapUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const openStreetMapAttribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
const cartoAttribution = `${openStreetMapAttribution}, &copy; <a href="https://carto.com/attribution/">CARTO</a>`

export type MapAppearance = 'light' | 'dark'

export interface Basemap {
  url: string
  attribution: string
  carto: boolean
}

export function getBasemap(appearance: MapAppearance): Basemap {
  const override = import.meta.env.VITE_TILE_URL?.trim()
  const key = import.meta.env.VITE_CARTO_BASEMAPS_KEY?.trim()

  if (!override && key) {
    const style = appearance === 'dark' ? 'dark_all' : 'light_all'
    return {
      url: `https://basemaps.cartocdn.com/${style}/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(key)}`,
      attribution: cartoAttribution,
      carto: true,
    }
  }

  return {
    url: override || openStreetMapUrl,
    attribution: import.meta.env.VITE_TILE_ATTRIBUTION || openStreetMapAttribution,
    carto: false,
  }
}
