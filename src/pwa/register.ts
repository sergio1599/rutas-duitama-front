const pageLoaded = () => new Promise<void>(resolve => {
  if (document.readyState === 'complete') resolve()
  else window.addEventListener('load', () => resolve(), { once: true })
})

// Before an update the waiting worker asks every window in its scope which registration it
// belongs to, so a tab of a nested deployment (root and /piloto/ on one origin) is not
// mistaken for another tab of this app.
function answerScopeQuestions(container: ServiceWorkerContainer) {
  container.addEventListener('message', event => {
    if (event.data?.type !== 'WHICH_SCOPE') return
    const port = event.ports[0]
    void container.getRegistration().then(registration => port?.postMessage({ type: 'SCOPE', scope: registration?.scope }))
  })
}

// Production-only: dev servers must never be controlled by a cached build.
export async function registerPwa(): Promise<ServiceWorkerRegistration | undefined> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return undefined
  const base = import.meta.env.BASE_URL
  answerScopeQuestions(navigator.serviceWorker)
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
