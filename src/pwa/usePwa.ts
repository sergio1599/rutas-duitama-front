import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'

export type InstallState = 'native' | 'help' | 'unavailable' | 'installed'
/** Which manual steps to show where the browser has no install prompt. */
export type InstallHelp = 'ios-safari' | 'ios-browser' | 'android' | 'macos-safari'
export type UpdateState = 'none' | 'available' | 'updating' | 'close-others'
export type Pwa = {
  install: InstallState
  help: InstallHelp | null
  promptInstall: () => Promise<void>
  online: boolean
  update: UpdateState
  applyUpdate: () => void
}

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<unknown> }

// Captured at import time: Chromium may fire beforeinstallprompt before React mounts.
let deferredPrompt: InstallPromptEvent | null = null
let appInstalled = false
const installListeners = new Set<() => void>()
const notifyInstall = () => installListeners.forEach(listener => listener())

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault()
    deferredPrompt = event as InstallPromptEvent
    notifyInstall()
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    appInstalled = true
    notifyInstall()
  })
}

const standaloneQuery = '(display-mode: standalone)'
function isStandalone(): boolean {
  return window.matchMedia?.(standaloneQuery).matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

// iOS 16.4+ lets every browser add to the home screen from its share sheet; Android browsers
// offer it from their menu; Safari 17+ on macOS adds web apps to the Dock. Desktop Firefox cannot.
function manualHelp(): InstallHelp | null {
  const agent = navigator.userAgent
  const ios = /iPad|iPhone|iPod/.test(agent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  if (ios) return /CriOS|EdgiOS|FxiOS|OPiOS/.test(agent) ? 'ios-browser' : 'ios-safari'
  if (/Android/.test(agent)) return 'android'
  const safari = /Macintosh/.test(agent) && /Safari\//.test(agent) && !/Chrome|Chromium|Edg|Firefox|OPR/.test(agent)
  const version = Number(agent.match(/Version\/(\d+)/)?.[1] ?? 0)
  return safari && version >= 17 ? 'macos-safari' : null
}

function installState(): InstallState {
  if (appInstalled || isStandalone()) return 'installed'
  if (deferredPrompt) return 'native'
  return manualHelp() ? 'help' : 'unavailable'
}

function subscribeInstall(listener: () => void) {
  installListeners.add(listener)
  const media = window.matchMedia?.(standaloneQuery)
  media?.addEventListener('change', listener)
  return () => {
    installListeners.delete(listener)
    media?.removeEventListener('change', listener)
  }
}

function subscribeOnline(listener: () => void) {
  window.addEventListener('online', listener)
  window.addEventListener('offline', listener)
  return () => {
    window.removeEventListener('online', listener)
    window.removeEventListener('offline', listener)
  }
}

async function promptInstall() {
  const event = deferredPrompt
  if (!event) return
  // A prompt event can be used once; clear it whatever the user decides.
  deferredPrompt = null
  notifyInstall()
  await event.prompt()
  await event.userChoice.catch(() => undefined)
}

export function usePwa(
  registration?: Promise<ServiceWorkerRegistration | undefined>,
  reload: () => void = () => window.location.reload(),
): Pwa {
  const install = useSyncExternalStore(subscribeInstall, installState, () => 'unavailable' as const)
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true)
  const [update, setUpdate] = useState<UpdateState>('none')
  const current = useRef<ServiceWorkerRegistration | null>(null)
  const requested = useRef(false)
  const reloadRef = useRef(reload)
  reloadRef.current = reload

  useEffect(() => {
    const container = navigator.serviceWorker
    if (!registration || !container) return
    let active = true
    const cleanups: (() => void)[] = []
    const markAvailable = () => setUpdate(state => state === 'none' ? 'available' : state)
    // A worker installed while another controls the page is an update; the first install is not.
    // A waiting worker turns redundant when a newer build replaces it or the browser drops it:
    // offer the newer one, or clear the notice so its button does not stay stuck.
    // A worker that reached activation retires as redundant during every later update: ignore it.
    const watch = (worker: ServiceWorker, found: ServiceWorkerRegistration) => {
      let activated = false
      const onState = () => {
        if (worker.state === 'installed' && container.controller) markAvailable()
        if (worker.state === 'activating' || worker.state === 'activated') activated = true
        if (worker.state !== 'redundant' || activated) return
        requested.current = false
        setUpdate(found.waiting && container.controller ? 'available' : 'none')
      }
      worker.addEventListener('statechange', onState)
      cleanups.push(() => worker.removeEventListener('statechange', onState))
    }
    const onControllerChange = () => {
      if (!requested.current) return
      requested.current = false
      reloadRef.current()
    }
    container.addEventListener('controllerchange', onControllerChange)
    cleanups.push(() => container.removeEventListener('controllerchange', onControllerChange))
    void registration.then(found => {
      if (!active || !found) return
      current.current = found
      if (found.waiting) watch(found.waiting, found)
      if (found.waiting && container.controller) markAvailable()
      if (found.installing) watch(found.installing, found)
      const onUpdateFound = () => { if (found.installing) watch(found.installing, found) }
      found.addEventListener('updatefound', onUpdateFound)
      cleanups.push(() => found.removeEventListener('updatefound', onUpdateFound))
    })
    return () => {
      active = false
      cleanups.forEach(cleanup => cleanup())
    }
  }, [registration])

  const applyUpdate = useCallback(() => {
    const waiting = current.current?.waiting
    if (!waiting) return
    setUpdate('updating')
    requested.current = true
    const channel = new MessageChannel()
    channel.port1.onmessage = event => {
      if (event.data?.type !== 'CLOSE_OTHER_TABS') return
      requested.current = false
      setUpdate('close-others')
      channel.port1.close()
    }
    waiting.postMessage({ type: 'REQUEST_UPDATE' }, [channel.port2])
  }, [])

  return { install, help: install === 'help' ? manualHelp() : null, promptInstall, online, update, applyUpdate }
}
