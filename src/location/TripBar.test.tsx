import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { es } from '../i18n/messages/es'
import type { Alternative, Leg, TransferAlternative } from '../planner/types'
import { advanceProgress, startProgress, type Fix, type TripProgress } from './progress'
import { TripBar, tripCopy } from './TripBar'
import type { LiveLocation } from './useLiveLocation'

// Local plane around Duitama: x metres east, y metres north of the base point.
const BASE = { lat: 5.82, lon: -73.03 }
const M_PER_DEG = 111195
const at = (x: number, y: number) => ({
  lat: BASE.lat + y / M_PER_DEG,
  lon: BASE.lon + x / (M_PER_DEG * Math.cos((BASE.lat * Math.PI) / 180)),
})
const leg = (kind: Leg['kind'], from: [number, number], to: [number, number]): Leg => {
  const a = at(...from)
  const b = at(...to)
  return { kind, distance_m: 0, geometry: { type: 'LineString', coordinates: [[a.lon, a.lat], [b.lon, b.lat]] }, provenance: {} }
}
const section = (route_code: string, direction: 1 | 2) => ({ pattern_id: `${route_code}-${direction}`, route_code, direction, operator: 'Héroes' })

// Walk 100 m east to A, bus 600 m north to B, walk 100 m east to the destination.
const direct = { id: 'direct', ...section('12', 1), legs: [
  leg('walk', [0, 0], [100, 0]),
  leg('bus', [100, 0], [100, 600]),
  leg('walk', [100, 600], [200, 600]),
] } as unknown as Alternative

const transfer = { kind: 'transfer', id: 'transfer', first: section('12', 1), second: section('7', 2), legs: [
  leg('walk', [0, 0], [100, 0]),
  leg('bus', [100, 0], [100, 600]),
  leg('walk', [100, 600], [200, 600]),
  leg('bus', [200, 600], [200, 1200]),
  leg('walk', [200, 1200], [300, 1200]),
] } as unknown as TransferAlternative

// 0 m walks after each bus, as in the contract examples, and a 27 m bus leg.
const zeroFinalWalk = { ...direct, legs: [direct.legs[0], direct.legs[1], leg('walk', [100, 600], [100, 600])] } as unknown as Alternative
const zeroTransferWalk = { ...transfer, legs: [
  transfer.legs[0], transfer.legs[1],
  leg('walk', [100, 600], [100, 600]),
  leg('bus', [100, 600], [700, 600]),
  leg('walk', [700, 600], [800, 600]),
] } as unknown as TransferAlternative
const shortBus = { ...direct, legs: [direct.legs[0], leg('bus', [100, 0], [100, 27]), leg('walk', [100, 27], [200, 27])] } as unknown as Alternative

let clock = 0
const fix = (x: number, y: number, extra: Partial<Fix> = {}): Fix => ({ ...at(x, y), accuracy: 10, timestamp: (clock += 1000), ...extra })
const run = (journey: Alternative | TransferAlternative, ...fixes: Fix[]) =>
  fixes.reduce<TripProgress>((p, f) => advanceProgress(p, journey, f), startProgress(journey))
const copy = (progress: TripProgress, journey: Alternative | TransferAlternative = direct) => tripCopy(journey, progress, es, 'es')
const live = (overrides: Partial<LiveLocation> = {}): LiveLocation => ({ status: 'active', fix: fix(0, 0), retry: vi.fn(), ...overrides })

it('lets a traveler open the route legs while GPS is taking too long', () => {
  render(<TripBar journey={direct} progress={startProgress(direct)}
    location={live({ status: 'slow', fix: null })} onFinish={vi.fn()} />)
  expect(screen.getByRole('status')).toHaveTextContent('La señal GPS está tardando')
  expect(screen.getByRole('button', { name: 'Reintentar' })).toBeEnabled()
  fireEvent.click(screen.getByText('Ver tramos sin GPS'))
  const details = screen.getByText('Ver tramos sin GPS').closest('details')!
  expect(details).toHaveAttribute('open')
  expect(details).toHaveTextContent('Caminata de entrada')
  expect(details).toHaveTextContent('sentido 1')
  expect(details).toHaveTextContent('Caminata de salida')
})

describe('tripCopy', () => {
  it('shows walk to A, then wait at A, then remaining to B', () => {
    const walking = copy(run(direct, fix(0, 0)))
    expect(walking.stage).toBe('Camina hasta A')
    expect(walking.headline).toBe('Faltan ~100 m')
    expect(walking.detail).toBe('para subir en A')

    const waiting = copy(run(direct, fix(0, 0), fix(100, 0)))
    expect(waiting.stage).toBe('Espera la buseta 12 en A')

    const riding = copy(run(direct, fix(0, 0), fix(100, 0), fix(100, 150), fix(100, 300)))
    expect(riding.stage).toBe('En la buseta · Ruta 12, sentido 1')
    expect(riding.headline).toBe('Faltan ~300 m')
    expect(riding.detail).toBe('para bajarte en B (punto sugerido)')

    const lastWalk = copy(run(direct, fix(0, 0), fix(100, 0), fix(100, 300), fix(100, 600), fix(140, 600)))
    expect(lastWalk.stage).toBe('Camina a tu destino')
    expect(lastWalk.detail).toBe('para llegar a tu destino')
  })

  it('switches to prepare under 150 m and get off under 30 m', () => {
    const prepare = copy(run(direct, fix(100, 0), fix(100, 300), fix(100, 470)))
    expect(prepare.headline).toBe('Prepárate: B a ~130 m')
    expect(prepare.detail).toBe('para bajarte en B (punto sugerido)')

    const transferPrepare = copy(run(transfer, fix(100, 0), fix(100, 300), fix(100, 500)), transfer)
    expect(transferPrepare.headline).toBe('Prepárate: 1 a ~100 m')

    // Real fixes approaching and passing B: prepare, get off, then the final walk.
    const approaching = run(direct, fix(100, 0), fix(100, 300), fix(100, 470))
    const atB = advanceProgress(approaching, direct, fix(100, 580))
    const pastB = advanceProgress(atB, direct, fix(140, 600))
    expect([approaching, atB, pastB].map(p => copy(p).headline)).toEqual(['Prepárate: B a ~130 m', 'Bájate aquí (B)', 'Faltan ~60 m'])
    // The detail does not repeat the headline: it says what comes after getting off.
    expect(copy(atB).detail).toBe('Punto sugerido · luego camina a tu destino')
    expect(copy(pastB).stage).toBe('Camina a tu destino')
    expect(copy(atB).announce).not.toBe(copy(approaching).announce)

    const atOne = run(transfer, fix(100, 0), fix(100, 300), fix(100, 580))
    expect(copy(atOne, transfer).headline).toBe('Bájate aquí (1)')
    expect(copy(atOne, transfer).detail).toBe('Punto sugerido · luego camina hasta 2')
  })

  it('asks to get off bus 1 before waiting for bus 2 across a 0 m transfer walk', () => {
    const riding = run(zeroTransferWalk, fix(100, 0), fix(100, 300))
    const nearOne = advanceProgress(riding, zeroTransferWalk, fix(100, 580))
    const atOne = advanceProgress(nearOne, zeroTransferWalk, fix(100, 600))
    const steps = [riding, nearOne, atOne].map(p => copy(p, zeroTransferWalk))
    expect(steps.map(c => c.headline)).toEqual(['Faltan ~300 m', 'Bájate aquí (1)', 'Faltan ~600 m'])
    expect(steps.map(c => c.stage)).toEqual(['En la buseta · Ruta 12, sentido 1', 'En la buseta · Ruta 12, sentido 1', 'Espera la buseta 7 en 2'])
    expect(steps.map(c => c.section.route_code)).toEqual(['12', '12', '7'])
    expect(steps[1].detail).toBe('Punto sugerido · luego espera la buseta 7 en 2')
  })

  it('asks to get off at B before arriving across a 0 m final walk', () => {
    const prepare = run(zeroFinalWalk, fix(100, 0), fix(100, 300), fix(100, 500))
    const nearB = advanceProgress(prepare, zeroFinalWalk, fix(100, 580))
    const atB = advanceProgress(nearB, zeroFinalWalk, fix(100, 600))
    expect([prepare, nearB, atB].map(p => copy(p, zeroFinalWalk).headline)).toEqual(['Prepárate: B a ~100 m', 'Bájate aquí (B)', 'Llegaste a tu destino'])
    expect(copy(nearB, zeroFinalWalk).stage).toBe('En la buseta · Ruta 12, sentido 1')
    expect(copy(nearB, zeroFinalWalk).detail).toBe('Punto sugerido')
  })

  it('waits at A for a 27 m bus leg, then asks to get off', () => {
    const atA = run(shortBus, fix(0, 0), fix(100, 0))
    expect(copy(atA, shortBus).stage).toBe('Espera la buseta 12 en A')
    const aboard = advanceProgress(atA, shortBus, fix(100, 15))
    expect(copy(aboard, shortBus)).toMatchObject({ stage: 'En la buseta · Ruta 12, sentido 1', headline: 'Bájate aquí (B)' })
  })

  it('keeps saying wait at A on a weak or off-route reading before boarding', () => {
    const waiting = run(direct, fix(0, 0), fix(100, 0))
    const weak = advanceProgress(waiting, direct, fix(100, 10, { accuracy: 300 }))
    const off = advanceProgress(waiting, direct, fix(300, 0))
    expect(weak.status).toBe('weak_signal')
    expect(off.status).toBe('off_route')
    for (const p of [weak, off]) expect(copy(p).stage).toBe('Espera la buseta 12 en A')
    const riding = run(direct, fix(100, 0), fix(100, 300))
    expect(copy(advanceProgress(riding, direct, fix(100, 320, { accuracy: 300 }))).stage).toBe('En la buseta · Ruta 12, sentido 1')
  })

  it('shows arrived, weak signal, off route and need-location states', () => {
    const arrived = copy(run(direct, fix(100, 0), fix(100, 300), fix(100, 600), fix(150, 600), fix(195, 600)))
    expect(arrived.headline).toBe('Llegaste a tu destino')
    expect(arrived.announce).toContain('Llegaste a tu destino')

    const reliable = run(direct, fix(100, 0), fix(100, 300))
    const weak = copy(advanceProgress(reliable, direct, fix(100, 320, { accuracy: 300 })))
    expect(weak.headline).toBe('Buscando señal GPS…')
    expect(weak.detail).toContain('Faltan ~300 m')

    const off = copy(advanceProgress(reliable, direct, fix(400, 300)))
    expect(off.headline).toBe('Estás fuera de la ruta sugerida')
    expect(off.detail).toMatch(/^B a ~\d+ m en línea recta$/)

    render(<TripBar journey={direct} progress={startProgress(direct)} location={live({ status: 'denied', fix: null })} onFinish={vi.fn()} />)
    const bar = screen.getByRole('region', { name: 'Viaje en curso' })
    expect(bar).toHaveTextContent('Activa la ubicación para ver cuánto falta')
    expect(bar).toHaveTextContent('Tu ubicación se usa solo en este dispositivo.')
  })

  it('does not change the announcement between two fixes in the same stage', () => {
    const first = run(direct, fix(100, 0), fix(100, 200))
    const second = advanceProgress(first, direct, fix(100, 260))
    expect(copy(first).headline).not.toBe(copy(second).headline)
    expect(copy(first).announce).toBe(copy(second).announce)

    const prepare = advanceProgress(second, direct, fix(100, 470))
    expect(copy(prepare).announce).not.toBe(copy(second).announce)
    const closer = advanceProgress(prepare, direct, fix(100, 520))
    expect(copy(closer).announce).toBe(copy(prepare).announce)
  })
})

describe('TripBar', () => {
  it('renders 3 stage segments for direct and 5 for transfer', () => {
    const { unmount } = render(<TripBar journey={direct} progress={run(direct, fix(100, 0), fix(100, 300))} location={live()} onFinish={vi.fn()} />)
    const stages = screen.getByRole('list', { name: 'Etapa 2 de 3' })
    const items = within(stages).getAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(items.map(item => item.dataset.state)).toEqual(['done', 'current', 'pending'])
    expect(items.map(item => item.textContent)).toEqual(['Caminar', 'Buseta', 'Caminar'])
    expect(items[1].style.getPropertyValue('--stage-progress')).toBe('50%')
    unmount()

    render(<TripBar journey={transfer} progress={startProgress(transfer)} location={live()} onFinish={vi.fn()} />)
    expect(within(screen.getByRole('list', { name: 'Etapa 1 de 5' })).getAllByRole('listitem')).toHaveLength(5)
  })

  it('keeps the bus being left as the current stage while asking to get off', () => {
    const stateOf = (journey: Alternative | TransferAlternative, progress: TripProgress, name: string) => {
      const { unmount } = render(<TripBar journey={journey} progress={progress} location={live()} onFinish={vi.fn()} />)
      const items = within(screen.getByRole('list', { name })).getAllByRole('listitem')
      const states = items.map(item => item.dataset.state)
      const share = items.find(item => item.dataset.state === 'current')?.style.getPropertyValue('--stage-progress')
      unmount()
      return { states, share }
    }
    // Direct, 20 m before B: the engine is on the final walk, the bar still on the bus.
    const nearB = run(direct, fix(100, 0), fix(100, 300), fix(100, 580))
    expect(nearB.legIndex).toBe(2)
    expect(stateOf(direct, nearB, 'Etapa 2 de 3')).toEqual({ states: ['done', 'current', 'pending'], share: '97%' })
    // 0 m transfer walk, 20 m before 1: the engine waits for bus 2, the bar is still on bus 1.
    const nearOne = run(zeroTransferWalk, fix(100, 0), fix(100, 300), fix(100, 580))
    expect(nearOne.legIndex).toBe(3)
    expect(stateOf(zeroTransferWalk, nearOne, 'Etapa 2 de 5')).toEqual({ states: ['done', 'current', 'pending', 'pending', 'pending'], share: '97%' })
    // Once at 1, the bar moves on to bus 2.
    const atOne = advanceProgress(nearOne, zeroTransferWalk, fix(100, 600))
    expect(stateOf(zeroTransferWalk, atOne, 'Etapa 4 de 5').states).toEqual(['done', 'done', 'done', 'current', 'pending'])
  })

  it('shows the route badge, the copy and finishes from a full-width button', () => {
    const onFinish = vi.fn()
    const heroes = { ...direct, route_code: 'B7' }
    render(<TripBar journey={heroes} progress={run(heroes, fix(100, 0), fix(100, 300))} location={live()} onFinish={onFinish} className="sheet" />)
    const bar = screen.getByRole('region', { name: 'Viaje en curso' })
    expect(bar).toHaveAttribute('id', 'viaje')
    expect(bar).toHaveClass('sheet')
    expect(within(bar).getByText('B7')).toHaveAttribute('data-operator-family', 'B')
    expect(bar).toHaveTextContent('En la buseta · Ruta B7, sentido 1')
    expect(bar).toHaveTextContent('Faltan ~300 m')
    expect(bar.querySelector('[aria-live=polite]')).toHaveTextContent('En la buseta · Ruta B7, sentido 1')
    fireEvent.click(within(bar).getByRole('button', { name: 'Finalizar viaje' }))
    expect(onFinish).toHaveBeenCalledOnce()
  })

  it('offers a retry when location is unavailable', () => {
    const retry = vi.fn()
    render(<TripBar journey={direct} progress={startProgress(direct)} location={live({ status: 'error', fix: null, retry })} onFinish={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    expect(retry).toHaveBeenCalledOnce()
  })

  it('plays the exit, then reports it once the transition ends or the fallback elapses', () => {
    vi.useFakeTimers()
    try {
      const onExited = vi.fn()
      const props = { journey: direct, progress: startProgress(direct), location: live(), onFinish: vi.fn(), onExited }
      const { rerender } = render(<TripBar {...props} />)
      const bar = screen.getByRole('region', { name: 'Viaje en curso' })
      expect(bar).toHaveAttribute('data-state', 'open')
      rerender(<TripBar {...props} closing />)
      expect(bar).toHaveAttribute('data-state', 'closing')
      expect(bar).toHaveAttribute('inert')
      fireEvent.transitionEnd(bar)
      expect(onExited).toHaveBeenCalledOnce()

      onExited.mockClear()
      rerender(<TripBar {...props} />)
      rerender(<TripBar {...props} closing />)
      vi.advanceTimersByTime(249)
      expect(onExited).not.toHaveBeenCalled()
      vi.advanceTimersByTime(1)
      expect(onExited).toHaveBeenCalledOnce()
    } finally {
      vi.useRealTimers()
    }
  })
})
