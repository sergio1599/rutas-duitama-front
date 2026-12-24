import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useLiveLocation } from './useLiveLocation'

type Ok = (p: GeolocationPosition) => void
type Err = (e: { code: number }) => void

function setup(opts: { permission?: 'granted' | 'denied' | 'prompt' | 'reject' | 'none' } = {}) {
  const calls: { ok: Ok; err: Err; options: PositionOptions }[] = []
  let nextId = 1
  const watchPosition = vi.fn((ok: Ok, err: Err, options: PositionOptions) => {
    calls.push({ ok, err, options })
    return nextId++
  })
  const clearWatch = vi.fn()
  const nav: Record<string, unknown> = { geolocation: { watchPosition, clearWatch } }
  const permission = opts.permission ?? 'none'
  if (permission === 'reject') {
    nav.permissions = { query: vi.fn(() => Promise.reject(new Error('nope'))) }
  } else if (permission !== 'none') {
    nav.permissions = { query: vi.fn(() => Promise.resolve({ state: permission })) }
  }
  vi.stubGlobal('navigator', nav)
  return { calls, watchPosition, clearWatch }
}

const position = (lat: number, lon: number): GeolocationPosition =>
  ({ coords: { latitude: lat, longitude: lon, accuracy: 12 }, timestamp: 1000 }) as GeolocationPosition

const flush = () => act(async () => { await Promise.resolve() })

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
  document.dispatchEvent(new Event('visibilitychange'))
}

describe('useLiveLocation', () => {
  beforeEach(() => setHidden(false))
  afterEach(() => vi.unstubAllGlobals())

  it('is unavailable when watchPosition is missing', async () => {
    vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: vi.fn() } })
    const { result } = renderHook(() => useLiveLocation({ highAccuracy: false }))
    await flush()
    expect(result.current.status).toBe('unavailable')
    expect(result.current.fix).toBeNull()
  })

  it('watches without the permissions API and becomes active', async () => {
    const { calls, watchPosition } = setup()
    const { result } = renderHook(() => useLiveLocation({ highAccuracy: false }))
    await flush()
    expect(result.current.status).toBe('locating')
    expect(watchPosition).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), {
      enableHighAccuracy: false,
      maximumAge: 5000,
      timeout: 20000,
    })
    act(() => calls[0].ok(position(5.8, -73.0)))
    expect(result.current.status).toBe('active')
    expect(result.current.fix).toEqual({ lat: 5.8, lon: -73.0, accuracy: 12, timestamp: 1000 })
  })

  it('offers recovery after a long wait and accepts a fix after retry', () => {
    vi.useFakeTimers()
    try {
      const { calls, clearWatch } = setup()
      const { result, unmount } = renderHook(() => useLiveLocation({ highAccuracy: true }))
      act(() => vi.advanceTimersByTime(12000))
      expect(result.current.status).toBe('slow')
      act(() => result.current.retry())
      expect(result.current.status).toBe('locating')
      expect(clearWatch).toHaveBeenCalledWith(1)
      act(() => calls[1].ok(position(5.8, -73.0)))
      act(() => vi.advanceTimersByTime(12000))
      expect(result.current.status).toBe('active')
      unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('watches when the permission query fails', async () => {
    const { watchPosition } = setup({ permission: 'reject' })
    renderHook(() => useLiveLocation({ highAccuracy: false }))
    await flush()
    expect(watchPosition).toHaveBeenCalledTimes(1)
  })

  it('does not watch when permission is already denied', async () => {
    const { watchPosition } = setup({ permission: 'denied' })
    const { result } = renderHook(() => useLiveLocation({ highAccuracy: false }))
    await flush()
    expect(result.current.status).toBe('denied')
    expect(watchPosition).not.toHaveBeenCalled()
  })

  it('marks denied on error code 1 and clears the watch', async () => {
    const { calls, clearWatch } = setup()
    const { result } = renderHook(() => useLiveLocation({ highAccuracy: false }))
    await flush()
    act(() => calls[0].err({ code: 1 }))
    expect(result.current.status).toBe('denied')
    expect(clearWatch).toHaveBeenCalledWith(1)
  })

  it('keeps the last fix on timeout errors', async () => {
    const { calls, clearWatch } = setup()
    const { result } = renderHook(() => useLiveLocation({ highAccuracy: false }))
    await flush()
    act(() => calls[0].ok(position(5.8, -73.0)))
    act(() => calls[0].err({ code: 3 }))
    expect(result.current.status).toBe('error')
    expect(result.current.fix?.lat).toBe(5.8)
    expect(clearWatch).not.toHaveBeenCalled()
  })

  it('restarts with high accuracy when asked', async () => {
    const { calls, clearWatch } = setup()
    const { rerender } = renderHook(({ h }) => useLiveLocation({ highAccuracy: h }), {
      initialProps: { h: false },
    })
    await flush()
    rerender({ h: true })
    await flush()
    expect(clearWatch).toHaveBeenCalledWith(1)
    expect(calls).toHaveLength(2)
    expect(calls[1].options.enableHighAccuracy).toBe(true)
  })

  it('pauses while hidden and resumes when visible', async () => {
    const { calls, clearWatch } = setup()
    renderHook(() => useLiveLocation({ highAccuracy: false }))
    await flush()
    act(() => setHidden(true))
    expect(clearWatch).toHaveBeenCalledWith(1)
    act(() => setHidden(false))
    expect(calls).toHaveLength(2)
  })

  it('retries after denial', async () => {
    const { calls, clearWatch } = setup()
    const { result } = renderHook(() => useLiveLocation({ highAccuracy: false }))
    await flush()
    act(() => calls[0].err({ code: 1 }))
    const retry = result.current.retry
    act(() => result.current.retry())
    await flush()
    expect(calls).toHaveLength(2)
    expect(result.current.status).toBe('locating')
    expect(result.current.retry).toBe(retry)
    expect(clearWatch).toHaveBeenCalled()
  })

  it('retry bypasses a denied permission query', async () => {
    const { watchPosition } = setup({ permission: 'denied' })
    const { result } = renderHook(() => useLiveLocation({ highAccuracy: false }))
    await flush()
    expect(watchPosition).not.toHaveBeenCalled()
    act(() => result.current.retry())
    await flush()
    expect(watchPosition).toHaveBeenCalledTimes(1)
    expect(result.current.status).toBe('locating')
  })

  it('clears the watch on unmount and ignores a late permission answer', async () => {
    const { clearWatch, watchPosition } = setup()
    const first = renderHook(() => useLiveLocation({ highAccuracy: false }))
    await flush()
    first.unmount()
    expect(clearWatch).toHaveBeenCalledWith(1)

    let resolve!: (v: { state: string }) => void
    vi.stubGlobal('navigator', {
      geolocation: { watchPosition, clearWatch },
      permissions: { query: () => new Promise((r) => (resolve = r)) },
    })
    watchPosition.mockClear()
    const second = renderHook(() => useLiveLocation({ highAccuracy: false }))
    second.unmount()
    await act(async () => resolve({ state: 'granted' }))
    expect(watchPosition).not.toHaveBeenCalled()
  })
})
