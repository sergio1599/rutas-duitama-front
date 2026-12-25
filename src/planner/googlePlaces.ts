const key = import.meta.env.VITE_GOOGLE_PLACES_KEY?.trim()

export const googlePlacesEnabled = Boolean(key)
export const googlePlacePrefix = 'google-place:'

type GoogleWindow = Window & {
  google?: { maps?: { importLibrary?: (name: string) => Promise<unknown> } }
  gm_authFailure?: () => void
  initDuitamaGooglePlaces?: () => void
}

let loading: Promise<void> | undefined

export function loadGooglePlaces(): Promise<void> {
  if (loading) return loading

  const browser = window as GoogleWindow
  loading = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    const clean = () => {
      window.clearTimeout(timeout)
      delete browser.initDuitamaGooglePlaces
      delete browser.gm_authFailure
    }
    const fail = () => {
      clean()
      script.remove()
      reject(new Error('Google Places UI Kit unavailable'))
    }
    const timeout = window.setTimeout(fail, 12000)
    browser.gm_authFailure = fail
    browser.initDuitamaGooglePlaces = () => {
      const library = browser.google?.maps?.importLibrary?.('places')
      if (!library) { fail(); return }
      void library.then(() => { clean(); resolve() }, fail)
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
