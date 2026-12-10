import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'

export type InstallState = 'native' | 'ios-help' | 'unavailable' | 'installed'
export type UpdateState = 'none' | 'available' | 'updating' | 'close-others'
export type Pwa = {
  install: InstallState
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

function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

function installState(): InstallState {
  if (appInstalled || isStandalone()) return 'installed'
  if (deferredPrompt) return 'native'
  return isIos() ? 'ios-help' : 'unavailable'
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
    const watch = (worker: ServiceWorker) => {
      const onState = () => { if (worker.state === 'installed' && container.controller) markAvailable() }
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
      if (found.waiting && container.controller) markAvailable()
      if (found.installing) watch(found.installing)
      const onUpdateFound = () => { if (found.installing) watch(found.installing) }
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

  return { install, promptInstall, online, update, applyUpdate }
}
