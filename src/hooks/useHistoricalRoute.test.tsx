import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { RouteId } from '../data/types'
import { candidate, controlledHttp } from '../test/controlledHttp'
import { useHistoricalRoute } from './useHistoricalRoute'

afterEach(() => vi.unstubAllGlobals())

describe('useHistoricalRoute', () => {
  it('loads the selected candidate through HTTP and exposes its validated data', async () => {
    const requests = controlledHttp()
    const { result } = renderHook(() => useHistoricalRoute('A3-1'))
    expect(result.current.state).toEqual({ status: 'loading', id: 'A3-1' })
    expect(requests).toHaveLength(1)
    expect(requests[0].url).toBe('/data/a3/A3-1-candidate.geojson')
    await act(async () => requests[0].respond(candidate('A3-1')))
    await waitFor(() => expect(result.current.state.status).toBe('ready'))
    expect(result.current.state).toMatchObject({ id: 'A3-1', route: { from: 'Cerro Pino', to: 'San Luis' } })
  })

  it('hides previous data immediately and ignores an older response despite ignored abort', async () => {
    const requests = controlledHttp()
    const { result, rerender } = renderHook(({ id }: { id: RouteId }) => useHistoricalRoute(id), { initialProps: { id: 'A3-1' } })
    rerender({ id: 'A3-2' })
    expect(requests).toHaveLength(2)
    expect(requests[0].signal?.aborted).toBe(true)
    expect(result.current.state).toEqual({ status: 'loading', id: 'A3-2' })
    await act(async () => requests[1].respond(candidate('A3-2')))
    await waitFor(() => expect(result.current.state.status).toBe('ready'))
    await act(async () => requests[0].respond(candidate('A3-1')))
    expect(result.current.state).toMatchObject({ status: 'ready', id: 'A3-2', route: { id: 'A3-2' } })
    rerender({ id: 'A3-1' })
    expect(result.current.state).toEqual({ status: 'loading', id: 'A3-1' })
  })

  it('reports an HTTP failure and replaces it with a validated route on retry', async () => {
    const requests = controlledHttp()
    const { result } = renderHook(() => useHistoricalRoute('A3-1'))
    expect(requests).toHaveLength(1)
    await act(async () => requests[0].respond({}, 503))
    await waitFor(() => expect(result.current.state.status).toBe('error'))
    expect(result.current.state).toMatchObject({ id: 'A3-1', message: expect.stringContaining('503') })
    act(() => result.current.retry())
    expect(requests).toHaveLength(2)
    expect(result.current.state).toEqual({ status: 'loading', id: 'A3-1' })
    expect(requests[0].signal?.aborted).toBe(true)
    await act(async () => requests[1].respond(candidate('A3-1')))
    await waitFor(() => expect(result.current.state.status).toBe('ready'))
  })

  it('cancels pending requests on retry and unmount, ignoring stale errors', async () => {
    const requests = controlledHttp()
    const { result, unmount } = renderHook(() => useHistoricalRoute('A3-1'))
    expect(requests).toHaveLength(1)
    act(() => result.current.retry())
    expect(requests[0].signal?.aborted).toBe(true)
    await act(async () => requests[0].reject(new Error('Respuesta antigua')))
    expect(result.current.state.status).toBe('loading')
    unmount()
    expect(requests[1].signal?.aborted).toBe(true)
    await act(async () => requests[1].respond(candidate('A3-1')))
  })

  it('does not revive an earlier ready result when returning to a direction during loading', async () => {
    const requests = controlledHttp()
    const { result, rerender } = renderHook(({ id }: { id: RouteId }) => useHistoricalRoute(id), { initialProps: { id: 'A3-1' } })
    await act(async () => requests[0].respond(candidate('A3-1')))
    expect(result.current.state.status).toBe('ready')
    rerender({ id: 'A3-2' })
    rerender({ id: 'A3-1' })
    expect(result.current.state).toEqual({ status: 'loading', id: 'A3-1' })
  })
})
