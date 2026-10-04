import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { candidate, controlledHttp } from './test/controlledHttp'

afterEach(() => vi.unstubAllGlobals())

const historicalNotice = 'Recorrido histórico de 2016. Operación actual sin confirmar'

describe('A3 explorer', () => {
  it('keeps the historical context and labeled selection available during loading and error', async () => {
    const requests = controlledHttp()
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Explorador A3' })).toBeInTheDocument()
    expect(screen.getByText(historicalNotice)).toBeInTheDocument()
    const selector = screen.getByRole('combobox', { name: 'Sentido del recorrido' })
    expect(within(selector).getByRole('option', { name: /A3-1 · Cerro Pino → San Luis/ })).toBeInTheDocument()
    expect(within(selector).getByRole('option', { name: /A3-2 · San Luis → Cerro Pino/ })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/Cargando.*A3-1/)
    await act(async () => requests[0].respond({}, 404))
    expect(screen.getByText(historicalNotice)).toBeInTheDocument()
    expect(selector).toBeEnabled()
    expect(screen.getByRole('status')).toHaveTextContent(/A3-1.*404/)
    expect(screen.queryByRole('region', { name: 'Detalle del recorrido' })).not.toBeInTheDocument()
  })

  it('shows both directions with source evidence and clears old details while switching', async () => {
    const requests = controlledHttp()
    render(<App />)
    expect(requests).toHaveLength(1)
    await act(async () => requests[0].respond(candidate('A3-1')))
    const details = screen.getByRole('region', { name: 'Detalle del recorrido' })
    expect(details).toHaveTextContent('A3-1')
    expect(details).toHaveTextContent('Cerro Pino → San Luis')
    expect(details).toHaveTextContent('Tundama')
    expect(details).toHaveTextContent(/Extracción del origen.*2016/)
    expect(within(details).getByRole('link', { name: /Ver evidencia/ })).toHaveAttribute('href', expect.stringContaining('https://'))
    expect(within(details).getByRole('link', { name: 'ODbL' })).toHaveAttribute('href', 'https://opendatacommons.org/licenses/odbl/1-0/')
    expect(screen.getByRole('region', { name: 'Mapa del recorrido histórico' })).toHaveTextContent('A3-1')
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'A3-2' } })
    expect(screen.queryByRole('region', { name: 'Detalle del recorrido' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Mapa del recorrido histórico' })).not.toHaveTextContent('A3-1')
    await act(async () => requests[1].respond(candidate('A3-2')))
    expect(screen.getByRole('region', { name: 'Detalle del recorrido' })).toHaveTextContent('San Luis → Cerro Pino')
    expect(screen.getByRole('status')).toHaveTextContent(/A3-2.*disponible/)
    expect(screen.getByText(/solicitan el descenso/)).toBeInTheDocument()
    expect(within(screen.getByRole('contentinfo')).getByRole('link', { name: /OpenStreetMap/ })).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright')
  })

  it('keeps A3-2 detail and viewport when an earlier A3-1 HTTP response arrives late', async () => {
    const requests = controlledHttp()
    render(<App />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'A3-2' } })
    await act(async () => requests[1].respond(candidate('A3-2')))
    await act(async () => requests[0].respond(candidate('A3-1')))
    expect(screen.getByRole('region', { name: 'Detalle del recorrido' })).toHaveTextContent('A3-2')
    expect(screen.getByRole('region', { name: 'Mapa del recorrido histórico' })).toHaveTextContent('A3-2')
    expect(screen.getByRole('status')).toHaveTextContent(/A3-2.*disponible/)
  })

  it('retries a failed HTTP request with the current selection', async () => {
    const requests = controlledHttp()
    render(<App />)
    expect(requests).toHaveLength(1)
    await act(async () => requests[0].reject(new TypeError('Failed to fetch')))
    expect(screen.getByRole('status')).toHaveTextContent(/No se pudo cargar.*A3-1/)
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar carga' }))
    expect(screen.getByRole('status')).toHaveTextContent(/Cargando.*A3-1/)
    await act(async () => requests[1].respond(candidate('A3-1')))
    expect(screen.getByRole('region', { name: 'Detalle del recorrido' })).toHaveTextContent('A3-1')
    expect(screen.queryByRole('button', { name: 'Reintentar carga' })).not.toBeInTheDocument()
  })

  it('retains native selector focus through keyboard selection and completed loading', async () => {
    const requests = controlledHttp()
    render(<App />)
    const selector = screen.getByRole('combobox')
    selector.focus()
    fireEvent.keyDown(selector, { key: 'ArrowDown' })
    // jsdom does not implement native select keyboard defaults; dispatch its change event.
    fireEvent.change(selector, { target: { value: 'A3-2' } })
    expect(selector).toHaveFocus()
    await act(async () => requests[1].respond(candidate('A3-2')))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/A3-2.*disponible/))
    expect(selector).toHaveFocus()
  })

  it('rejects wrong-route HTTP data without exposing a viewport or detail for another selection', async () => {
    const requests = controlledHttp()
    render(<App />)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'A3-2' } })
    await act(async () => requests[1].respond(candidate('A3-1')))
    expect(screen.getByRole('status')).toHaveTextContent(/A3-2.*otra ruta/)
    expect(screen.queryByRole('region', { name: 'Detalle del recorrido' })).not.toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Mapa del recorrido histórico' })).not.toHaveTextContent('A3-1')
  })
})
