const key = import.meta.env.VITE_GOOGLE_PLACES_KEY?.trim()

export const googlePlacesEnabled = Boolean(key)
export const googlePlacePrefix = 'google-place:'

export type GooglePlace = {
  location?: { lat(): number; lng(): number }
  fetchFields(options: { fields: string[] }): Promise<void>
}

export type GooglePlacePrediction = {
  placeId: string
  text: { text: string }
  structuredFormat?: {
    mainText?: { text: string }
    secondaryText?: { text: string }
  }
  toPlace(): GooglePlace
}

export type GooglePlacesLibrary = {
  AutocompleteSessionToken: new () => object
  AutocompleteSuggestion: {
    fetchAutocompleteSuggestions(request: {
      input: string
      includedRegionCodes: string[]
      language: string
      locationRestriction: typeof import('../location/geometry').duitamaCoverage
      region: string
      sessionToken: object
    }): Promise<{ suggestions: { placePrediction?: GooglePlacePrediction }[] }>
  }
}

type GoogleWindow = Window & {
  google?: { maps?: { importLibrary?: ImportLibrary } }
  gm_authFailure?: () => void
  initDuitamaGooglePlaces?: () => void
}

type ImportLibrary = (name: string) => Promise<unknown>
let loading: Promise<ImportLibrary> | undefined

function loadGoogleMaps() {
  if (loading) return loading

  const browser = window as GoogleWindow
  loading = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    const clean = () => {
      window.clearTimeout(timeout)
      delete browser.initDuitamaGooglePlaces
      delete browser.gm_authFailure
    }
    const fail = () => {
      clean()
      script.remove()
      reject(new Error('Google Maps JavaScript API unavailable'))
    }
    const timeout = window.setTimeout(fail, 12000)
    browser.gm_authFailure = fail
    browser.initDuitamaGooglePlaces = () => {
      const maps = browser.google?.maps
      if (!maps?.importLibrary) { fail(); return }
      clean()
      resolve(maps.importLibrary.bind(maps))
    }
    script.src = 'https://maps.googleapis.com/maps/api/js?' + new URLSearchParams({
      key: key ?? '', v: 'weekly', loading: 'async', region: 'CO', callback: 'initDuitamaGooglePlaces',
    })
    script.referrerPolicy = 'strict-origin-when-cross-origin'
    script.onerror = fail
    document.head.append(script)
  })
  return loading
}

export async function loadGooglePlaces(): Promise<GooglePlacesLibrary> {
  const importLibrary = await loadGoogleMaps()
  return await importLibrary('places') as GooglePlacesLibrary
}

export async function loadGoogleMapLibrary(): Promise<google.maps.MapsLibrary> {
  const importLibrary = await loadGoogleMaps()
  return await importLibrary('maps') as google.maps.MapsLibrary
}

export async function loadGoogleMarkerLibrary(): Promise<google.maps.MarkerLibrary> {
  const importLibrary = await loadGoogleMaps()
  return await importLibrary('marker') as google.maps.MarkerLibrary
}
