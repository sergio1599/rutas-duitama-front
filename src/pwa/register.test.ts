import { afterEach, describe, expect, it, vi } from 'vitest'
import { registerPwa } from './register'

function stubWorkerContainer(register: (url: string, options: RegistrationOptions) => Promise<unknown>) {
  const container = { register: vi.fn(register) }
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
})
