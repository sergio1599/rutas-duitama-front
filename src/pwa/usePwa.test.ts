import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Module = typeof import('./usePwa')
let usePwa: Module['usePwa']

class FakeWorker extends EventTarget {
  state: ServiceWorkerState = 'installing'
  posted: { message: unknown, port?: MessagePort }[] = []
  postMessage(message: unknown, transfer: Transferable[] = []) {
    this.posted.push({ message, port: transfer[0] as MessagePort })
  }
  become(state: ServiceWorkerState) {
    this.state = state
    this.dispatchEvent(new Event('statechange'))
  }
}

class FakeRegistration extends EventTarget {
  installing: FakeWorker | null = null
  waiting: FakeWorker | null = null
}

class FakeContainer extends EventTarget {
  controller: object | null = {}
}

function stubPlatform({ userAgent = 'Mozilla/5.0 (X11; Linux x86_64) Chrome/140', standalone = false, platform = 'Linux x86_64', maxTouchPoints = 0 } = {}) {
  const values = { userAgent, platform, maxTouchPoints, onLine: true, serviceWorker: container }
  const fake = Object.create(navigator)
  for (const [key, value] of Object.entries(values)) Object.defineProperty(fake, key, { value, configurable: true })
  vi.stubGlobal('navigator', fake)
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: standalone && query === '(display-mode: standalone)', addEventListener() {}, removeEventListener() {} }))
}

function installPromptEvent(outcome: 'accepted' | 'dismissed') {
  const event = new Event('beforeinstallprompt', { cancelable: true }) as Event & { prompt: () => Promise<void>, userChoice: Promise<{ outcome: string }> }
  event.prompt = vi.fn(async () => {})
  event.userChoice = Promise.resolve({ outcome })
  return event
}

let container: FakeContainer

const ios = {
  safari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  chrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.0.0 Mobile/15E148 Safari/604.1',
  edge: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 EdgiOS/140.0.0.0 Mobile/15E148 Safari/605.1.15',
  firefox: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/140.0 Mobile/15E148 Safari/605.1.15',
}
const android = {
  chrome: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
  firefox: 'Mozilla/5.0 (Android 15; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0',
}
const mac = {
  safari17: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  safari16: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 13_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Safari/605.1.15',
  chrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
}

beforeEach(async () => {
  container = new FakeContainer()
  stubPlatform()
  vi.resetModules()
  ;({ usePwa } = await import('./usePwa'))
})

afterEach(() => { vi.unstubAllGlobals() })

describe('install state', () => {
  it('is unavailable on desktop browsers that cannot install and offer no prompt', () => {
    const { result } = renderHook(() => usePwa())
    expect(result.current.install).toBe('unavailable')
    stubPlatform({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0' })
    expect(renderHook(() => usePwa()).result.current.install).toBe('unavailable')
  })

  it('keeps the browser prompt until the click, then clears it whatever the user chose', async () => {
    const event = installPromptEvent('dismissed')
    const { result } = renderHook(() => usePwa())
    act(() => { window.dispatchEvent(event) })
    expect(event.defaultPrevented).toBe(true)
    expect(result.current.install).toBe('native')
    expect(event.prompt).not.toHaveBeenCalled()
    await act(() => result.current.promptInstall())
    expect(event.prompt).toHaveBeenCalledTimes(1)
    expect(result.current.install).toBe('unavailable')
  })

  it('prefers the native prompt over manual help when an Android browser offers it', () => {
    stubPlatform({ userAgent: android.chrome })
    const { result } = renderHook(() => usePwa())
    expect(result.current.install).toBe('help')
    act(() => { window.dispatchEvent(installPromptEvent('accepted')) })
    expect(result.current.install).toBe('native')
  })

  it('remembers a prompt fired before React mounted', () => {
    const event = installPromptEvent('accepted')
    window.dispatchEvent(event)
    const { result } = renderHook(() => usePwa())
    expect(result.current.install).toBe('native')
  })

  it('becomes installed after appinstalled', () => {
    const { result } = renderHook(() => usePwa())
    act(() => { window.dispatchEvent(installPromptEvent('accepted')) })
    act(() => { window.dispatchEvent(new Event('appinstalled')) })
    expect(result.current.install).toBe('installed')
  })

  it('recognises standalone display mode', async () => {
    stubPlatform({ standalone: true })
    const { result } = renderHook(() => usePwa())
    expect(result.current.install).toBe('installed')
  })

  it.each([
    ['iPhone Safari', ios.safari, 'ios-safari'],
    ['iPhone Chrome', ios.chrome, 'ios-browser'],
    ['iPhone Edge', ios.edge, 'ios-browser'],
    ['iPhone Firefox', ios.firefox, 'ios-browser'],
    ['Android Firefox', android.firefox, 'android'],
    ['Android Chrome before its prompt', android.chrome, 'android'],
    ['Mac Safari 17', mac.safari17, 'macos-safari'],
  ])('offers manual help on %s', (_name, userAgent, help) => {
    stubPlatform({ userAgent })
    const { result } = renderHook(() => usePwa())
    expect(result.current.install).toBe('help')
    expect(result.current.help).toBe(help)
  })

  it('treats an iPad that reports a Mac as iOS', () => {
    stubPlatform({ userAgent: mac.safari17, platform: 'MacIntel', maxTouchPoints: 5 })
    expect(renderHook(() => usePwa()).result.current.help).toBe('ios-safari')
  })

  it('offers no manual help on Mac Safari before version 17 or on desktop Chrome without a prompt', () => {
    stubPlatform({ userAgent: mac.safari16 })
    expect(renderHook(() => usePwa()).result.current.install).toBe('unavailable')
    stubPlatform({ userAgent: mac.chrome })
    expect(renderHook(() => usePwa()).result.current.install).toBe('unavailable')
  })

  it('hides iOS help once added to the home screen', () => {
    stubPlatform({ userAgent: ios.safari })
    Object.defineProperty(navigator, 'standalone', { value: true, configurable: true })
    expect(renderHook(() => usePwa()).result.current.install).toBe('installed')
  })
})

describe('connection', () => {
  it('follows online and offline events', () => {
    const { result } = renderHook(() => usePwa())
    expect(result.current.online).toBe(true)
    act(() => {
      Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
      window.dispatchEvent(new Event('offline'))
    })
    expect(result.current.online).toBe(false)
    act(() => {
      Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
      window.dispatchEvent(new Event('online'))
    })
    expect(result.current.online).toBe(true)
  })
})

describe('updates', () => {
  it('reports a worker already waiting when the page loads', async () => {
    const registration = new FakeRegistration()
    registration.waiting = new FakeWorker()
    const { result } = renderHook(() => usePwa(Promise.resolve(registration as unknown as ServiceWorkerRegistration)))
    await waitFor(() => expect(result.current.update).toBe('available'))
  })

  it('reports an update found while the page is open, without reloading', async () => {
    const registration = new FakeRegistration()
    const reload = vi.fn()
    const { result } = renderHook(() => usePwa(Promise.resolve(registration as unknown as ServiceWorkerRegistration), reload))
    await act(async () => {})
    const worker = new FakeWorker()
    act(() => {
      registration.installing = worker
      registration.dispatchEvent(new Event('updatefound'))
    })
    expect(result.current.update).toBe('none')
    act(() => {
      registration.installing = null
      registration.waiting = worker
      worker.become('installed')
    })
    expect(result.current.update).toBe('available')
    expect(reload).not.toHaveBeenCalled()
  })

  it('ignores the first install, which has no previous controller', async () => {
    container.controller = null
    const registration = new FakeRegistration()
    const reload = vi.fn()
    const { result } = renderHook(() => usePwa(Promise.resolve(registration as unknown as ServiceWorkerRegistration), reload))
    await act(async () => {})
    const worker = new FakeWorker()
    act(() => {
      registration.installing = worker
      registration.dispatchEvent(new Event('updatefound'))
      worker.become('installed')
    })
    expect(result.current.update).toBe('none')
    act(() => { container.dispatchEvent(new Event('controllerchange')) })
    expect(reload).not.toHaveBeenCalled()
  })

  it('asks the waiting worker over a MessageChannel only on click and reloads once when control changes', async () => {
    const registration = new FakeRegistration()
    const worker = new FakeWorker()
    registration.waiting = worker
    const reload = vi.fn()
    const { result } = renderHook(() => usePwa(Promise.resolve(registration as unknown as ServiceWorkerRegistration), reload))
    await waitFor(() => expect(result.current.update).toBe('available'))
    expect(worker.posted).toEqual([])
    act(() => { result.current.applyUpdate() })
    expect(result.current.update).toBe('updating')
    expect(worker.posted).toHaveLength(1)
    expect(worker.posted[0].message).toEqual({ type: 'REQUEST_UPDATE' })
    expect(worker.posted[0].port).toBeInstanceOf(MessagePort)
    act(() => {
      container.dispatchEvent(new Event('controllerchange'))
      container.dispatchEvent(new Event('controllerchange'))
    })
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('asks to close other tabs when the worker reports them, and lets the user retry', async () => {
    const registration = new FakeRegistration()
    const worker = new FakeWorker()
    registration.waiting = worker
    const reload = vi.fn()
    const { result } = renderHook(() => usePwa(Promise.resolve(registration as unknown as ServiceWorkerRegistration), reload))
    await waitFor(() => expect(result.current.update).toBe('available'))
    act(() => { result.current.applyUpdate() })
    worker.posted[0].port!.postMessage({ type: 'CLOSE_OTHER_TABS' })
    await waitFor(() => expect(result.current.update).toBe('close-others'))
    expect(reload).not.toHaveBeenCalled()
    act(() => { result.current.applyUpdate() })
    expect(worker.posted).toHaveLength(2)
    expect(result.current.update).toBe('updating')
  })

  it('clears the notice when the waiting worker becomes redundant with nothing newer behind it', async () => {
    const registration = new FakeRegistration()
    const worker = new FakeWorker()
    worker.state = 'installed'
    registration.waiting = worker
    const reload = vi.fn()
    // One promise for every render, as main.tsx passes it.
    const found = Promise.resolve(registration as unknown as ServiceWorkerRegistration)
    const { result } = renderHook(() => usePwa(found, reload))
    await waitFor(() => expect(result.current.update).toBe('available'))
    act(() => { result.current.applyUpdate() })
    expect(result.current.update).toBe('updating')
    act(() => {
      registration.waiting = null
      worker.become('redundant')
    })
    expect(result.current.update).toBe('none')
    act(() => { container.dispatchEvent(new Event('controllerchange')) })
    expect(reload).not.toHaveBeenCalled()
  })

  it('offers the newer worker when it replaces the one waiting', async () => {
    const registration = new FakeRegistration()
    const worker = new FakeWorker()
    worker.state = 'installed'
    registration.waiting = worker
    const found = Promise.resolve(registration as unknown as ServiceWorkerRegistration)
    const { result } = renderHook(() => usePwa(found))
    await waitFor(() => expect(result.current.update).toBe('available'))
    act(() => { result.current.applyUpdate() })
    const newer = new FakeWorker()
    newer.state = 'installed'
    act(() => {
      registration.waiting = newer
      worker.become('redundant')
    })
    expect(result.current.update).toBe('available')
    act(() => { result.current.applyUpdate() })
    expect(newer.posted).toHaveLength(1)
  })

  it('still reloads when the worker that controlled the page retires during the update', async () => {
    const registration = new FakeRegistration()
    const reload = vi.fn()
    const found = Promise.resolve(registration as unknown as ServiceWorkerRegistration)
    const first = new FakeWorker()
    registration.installing = first
    const { result } = renderHook(() => usePwa(found, reload))
    await act(async () => {})
    act(() => {
      registration.installing = null
      first.become('activated')
    })
    const next = new FakeWorker()
    act(() => {
      registration.installing = next
      registration.dispatchEvent(new Event('updatefound'))
      registration.installing = null
      registration.waiting = next
      next.become('installed')
    })
    expect(result.current.update).toBe('available')
    act(() => { result.current.applyUpdate() })
    act(() => {
      registration.waiting = null
      next.become('activating')
      first.become('redundant')
      container.dispatchEvent(new Event('controllerchange'))
    })
    expect(reload).toHaveBeenCalledTimes(1)
  })
})
