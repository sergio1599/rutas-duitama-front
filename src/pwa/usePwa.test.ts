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

function stubPlatform({ userAgent = 'Mozilla/5.0 (X11; Linux x86_64) Chrome/140', standalone = false } = {}) {
  const values = { userAgent, platform: 'Linux x86_64', maxTouchPoints: 0, onLine: true, serviceWorker: container }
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

beforeEach(async () => {
  container = new FakeContainer()
  stubPlatform()
  vi.resetModules()
  ;({ usePwa } = await import('./usePwa'))
})

afterEach(() => { vi.unstubAllGlobals() })

describe('install state', () => {
  it('is unavailable until the browser offers its install prompt', () => {
    const { result } = renderHook(() => usePwa())
    expect(result.current.install).toBe('unavailable')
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

  it('offers manual help on iOS and hides it once added to the home screen', () => {
    stubPlatform({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile/15E148 Safari/604.1' })
    expect(renderHook(() => usePwa()).result.current.install).toBe('ios-help')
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
})
