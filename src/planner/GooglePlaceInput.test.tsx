import { act, fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { GooglePlaceInput } from './GooglePlaceInput'

vi.mock('./googlePlaces', () => ({
  googlePlacePrefix: 'google-place:',
  loadGooglePlaces: async () => {},
}))

it('shows the resolved nearby address if the details card fails', async () => {
  const { container, rerender } = render(<GooglePlaceInput labelId="origin" placeholder=""
    selectedId="terminal" onEdit={vi.fn()} />)
  await act(async () => {})
  fireEvent(container.querySelector('gmp-advanced-place-details-compact')!, new Event('gmp-error'))

  rerender(<GooglePlaceInput labelId="origin" placeholder="" selectedId="terminal"
    fallbackLabel="Cerca de Calle 3 (aprox.)" onEdit={vi.fn()} />)
  expect(screen.getByText('Cerca de Calle 3 (aprox.)')).toBeVisible()
  expect(screen.queryByText('Punto seleccionado')).not.toBeInTheDocument()
})

it('keeps a loaded Google place visible in the trip summary beyond the request timeout', async () => {
  vi.useFakeTimers()
  const onEdit = vi.fn()
  try {
    const { container, unmount } = render(<GooglePlaceInput labelId="origin" placeholder=""
      selectedId="terminal" onEdit={onEdit} />)
    await act(async () => {})
    const details = container.querySelector('gmp-advanced-place-details-compact')!
    const request = details.querySelector('gmp-place-details-place-request') as HTMLElement & { place: string }
    const edit = details.querySelector('gmp-place-button')!
    expect(request.place).toBe('terminal')
    expect(details.querySelector('gmp-place-name')).toBeInTheDocument()
    expect(container.querySelector('gmp-basic-place-autocomplete')).toBeNull()

    fireEvent(details, new Event('gmp-load'))
    act(() => vi.advanceTimersByTime(13000))
    expect(details).toBeInTheDocument()
    expect(screen.queryByText('Punto seleccionado')).not.toBeInTheDocument()
    fireEvent(edit, new Event('gmp-click'))
    expect(onEdit).toHaveBeenCalledOnce()
    unmount()
  } finally {
    vi.useRealTimers()
  }
})
