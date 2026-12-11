// Attribution is trusted deployment configuration, never GeoJSON content.
const openStreetMapUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const openStreetMapAttribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
const cartoAttribution = `${openStreetMapAttribution}, &copy; <a href="https://carto.com/attribution/">CARTO</a>`

export type MapAppearance = 'light' | 'dark'

export interface Basemap {
  url: string
  attribution: string
  carto: boolean
  labelsUrl?: string
}

export function getBasemap(appearance: MapAppearance): Basemap {
  const override = import.meta.env.VITE_TILE_URL?.trim()
  const key = import.meta.env.VITE_CARTO_BASEMAPS_KEY?.trim()

  if (!override && key) {
    const style = appearance === 'dark' ? 'dark_nolabels' : 'light_nolabels'
    const tileUrl = (layer: string) => `https://basemaps.cartocdn.com/${layer}/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(key)}`
    return {
      url: tileUrl(style),
      labelsUrl: tileUrl(appearance === 'dark' ? 'dark_only_labels' : 'light_only_labels'),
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

// Marker stacking in the marker pane (Leaflet adds the marker's screen y): trip stops above other markers,
// and the live dot above the stops, so riders always see themselves (they stand on B when getting off).
// The accuracy circle is a path in the overlay pane, under every marker.
export const stopPinZIndexOffset = 1000
export const liveDotZIndexOffset = 10_000
