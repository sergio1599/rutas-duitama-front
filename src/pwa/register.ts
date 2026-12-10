const pageLoaded = () => new Promise<void>(resolve => {
  if (document.readyState === 'complete') resolve()
  else window.addEventListener('load', () => resolve(), { once: true })
})

// Production-only: dev servers must never be controlled by a cached build.
export async function registerPwa(): Promise<ServiceWorkerRegistration | undefined> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return undefined
  const base = import.meta.env.BASE_URL
  // The ~2 MiB precache starts after the first load instead of competing with it.
  await pageLoaded()
  try {
    return await navigator.serviceWorker.register(`${base}sw.js`, { scope: base, updateViaCache: 'none' })
  } catch (error) {
    // The web app keeps working online without offline support.
    console.warn('No se pudo registrar el service worker', error)
    return undefined
  }
}
