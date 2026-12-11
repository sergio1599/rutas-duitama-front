import { afterEach, describe, expect, it, vi } from 'vitest'
import { registerPwa } from './register'

function stubWorkerContainer(register: (url: string, options: RegistrationOptions) => Promise<unknown>, scope = 'https://rutas.example/') {
  const container = Object.assign(new EventTarget(), { register: vi.fn(register), getRegistration: vi.fn(async () => ({ scope })) })
  vi.stubGlobal('navigator', { ...navigator, serviceWorker: container })
  return container
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('registerPwa', () => {
  it('registers sw.js under the deployment base in production builds', async () => {
    vi.stubEnv('PROD', true)
    vi.stubEnv('BASE_URL', '/piloto/')
    const registration = { scope: '/piloto/' }
    const container = stubWorkerContainer(async () => registration)
    await expect(registerPwa()).resolves.toBe(registration)
    expect(container.register).toHaveBeenCalledWith('/piloto/sw.js', { scope: '/piloto/', updateViaCache: 'none' })
  })

  it('waits for the page load so the precache does not compete with the first render', async () => {
    vi.stubEnv('PROD', true)
    vi.stubEnv('BASE_URL', '/')
    const readyState = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading')
    const container = stubWorkerContainer(async () => ({}))
    const pending = registerPwa()
    await Promise.resolve()
    expect(container.register).not.toHaveBeenCalled()
    readyState.mockReturnValue('complete')
    window.dispatchEvent(new Event('load'))
    await pending
    expect(container.register).toHaveBeenCalledTimes(1)
  })

  it('does nothing outside production builds', async () => {
    vi.stubEnv('PROD', false)
    const container = stubWorkerContainer(async () => ({}))
    await expect(registerPwa()).resolves.toBeUndefined()
    expect(container.register).not.toHaveBeenCalled()
  })

  it('keeps the web app running when the browser has no service workers', async () => {
    vi.stubEnv('PROD', true)
    vi.stubGlobal('navigator', {})
    await expect(registerPwa()).resolves.toBeUndefined()
  })

  it('keeps the web app running when registration fails', async () => {
    vi.stubEnv('PROD', true)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    stubWorkerContainer(async () => { throw new Error('denied') })
    await expect(registerPwa()).resolves.toBeUndefined()
    expect(warn).toHaveBeenCalled()
  })

  it('tells the waiting worker which deployment this page belongs to', async () => {
    vi.stubEnv('PROD', true)
    vi.stubEnv('BASE_URL', '/piloto/')
    const container = stubWorkerContainer(async () => ({}), 'https://rutas.example/piloto/')
    await registerPwa()
    const channel = new MessageChannel()
    const reply = new Promise(resolve => { channel.port1.onmessage = event => resolve(event.data) })
    container.dispatchEvent(new MessageEvent('message', { data: { type: 'WHICH_SCOPE' }, ports: [channel.port2] }))
    await expect(reply).resolves.toEqual({ type: 'SCOPE', scope: 'https://rutas.example/piloto/' })
    channel.port1.close()
  })
})
