import { Theme } from '@radix-ui/themes'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { setLang } from '../i18n'
import { PwaInstallButton, PwaStatus } from './PwaControls'
import type { Pwa } from './usePwa'

function pwa(overrides: Partial<Pwa> = {}): Pwa {
  return { install: 'unavailable', help: null, promptInstall: vi.fn(async () => {}), online: true, update: 'none', applyUpdate: vi.fn(), ...overrides }
}

const inTheme = (node: React.ReactNode) => render(<Theme>{node}</Theme>)

describe('PwaInstallButton', () => {
  it('renders nothing when installing is unavailable or already done', () => {
    const { container, rerender } = inTheme(<PwaInstallButton pwa={pwa()} />)
    expect(screen.queryByRole('button')).toBeNull()
    rerender(<Theme><PwaInstallButton pwa={pwa({ install: 'installed' })} /></Theme>)
    expect(container.querySelector('button')).toBeNull()
  })

  it('opens the native prompt from the install action', () => {
    const state = pwa({ install: 'native' })
    inTheme(<PwaInstallButton pwa={state} />)
    fireEvent.click(screen.getByRole('button', { name: 'Instalar app' }))
    expect(state.promptInstall).toHaveBeenCalledTimes(1)
  })

  it('hands focus back once the browser prompt closes, because the action disappears', async () => {
    const afterPrompt = vi.fn()
    let close!: () => void
    const state = pwa({ install: 'native', promptInstall: vi.fn(() => new Promise<void>(resolve => { close = resolve })) })
    inTheme(<PwaInstallButton pwa={state} onPromptClosed={afterPrompt} />)
    fireEvent.click(screen.getByRole('button', { name: 'Instalar app' }))
    expect(afterPrompt).not.toHaveBeenCalled()
    await act(async () => { close() })
    expect(afterPrompt).toHaveBeenCalledTimes(1)
  })

  it('explains Add to Home Screen on iOS and returns focus to the action when closed', async () => {
    inTheme(<PwaInstallButton pwa={pwa({ install: 'help', help: 'ios-safari' })} />)
    const trigger = screen.getByRole('button', { name: 'Instalar app' })
    trigger.focus()
    fireEvent.click(trigger)
    const dialog = await screen.findByRole('dialog', { name: 'Instalar en iPhone o iPad' })
    expect(within(dialog).getByText(/barra inferior de Safari/)).toBeVisible()
    expect(within(dialog).getByText(/Agregar a pantalla de inicio/)).toBeVisible()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Entendido' }))
    await act(async () => {})
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(trigger).toHaveFocus())
  })

  it.each([
    ['ios-browser', 'Instalar en iPhone o iPad', [/barra de direcciones o en el menú ⋯/, /Agregar a pantalla de inicio/]],
    ['android', 'Instalar en Android', [/menú del navegador \(⋮\)/, /Instalar app.*Agregar a la pantalla principal/]],
    ['macos-safari', 'Instalar en Mac', [/Archivo/, /Añadir al Dock/]],
  ] as const)('shows the %s steps', async (help, title, steps) => {
    inTheme(<PwaInstallButton pwa={pwa({ install: 'help', help })} />)
    fireEvent.click(screen.getByRole('button', { name: 'Instalar app' }))
    const dialog = await screen.findByRole('dialog', { name: title })
    for (const step of steps) expect(within(dialog).getByText(step)).toBeVisible()
    expect(within(dialog).queryByText(/Abre Rutas Duitama en Safari/)).toBeNull()
  })

  it('closes the iOS help with Escape without closing the menu that contains the action', async () => {
    const menuKeys = vi.fn()
    inTheme(<div onKeyDown={event => menuKeys(event.key)}><PwaInstallButton pwa={pwa({ install: 'help', help: 'ios-safari' })} /></div>)
    fireEvent.click(screen.getByRole('button', { name: 'Instalar app' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.keyDown(dialog, { key: 'Escape' })
    await act(async () => {})
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(menuKeys).not.toHaveBeenCalledWith('Escape')
  })
})

describe('PwaStatus', () => {
  it('stays silent while online with no update', () => {
    const { container } = inTheme(<PwaStatus pwa={pwa()} />)
    expect(container.textContent).toBe('')
  })

  it('announces offline exploration once, inside a live region that already existed while online', () => {
    const { container, rerender } = inTheme(<PwaStatus pwa={pwa()} />)
    const live = container.querySelector('[aria-live="polite"]')
    expect(live).not.toBeNull()
    expect(live).not.toHaveAttribute('hidden')
    rerender(<Theme><PwaStatus pwa={pwa({ online: false })} /></Theme>)
    expect(container.querySelector('[aria-live="polite"]')).toBe(live)
    expect(live).toHaveTextContent('Sin conexión. Puedes explorar los recorridos históricos')
    expect(screen.getAllByText('Sin conexión. Puedes explorar los recorridos históricos')).toHaveLength(1)
  })

  it('announces an available update through the same live region', () => {
    const { container, rerender } = inTheme(<PwaStatus pwa={pwa()} />)
    const live = container.querySelector('[aria-live="polite"]')
    rerender(<Theme><PwaStatus pwa={pwa({ update: 'available' })} /></Theme>)
    expect(live).toHaveTextContent('Actualización disponible')
  })

  it('applies an available update only from the Actualizar button', () => {
    const state = pwa({ update: 'available' })
    inTheme(<PwaStatus pwa={state} />)
    expect(screen.getByText('Actualización disponible')).toBeVisible()
    expect(state.applyUpdate).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar' }))
    expect(state.applyUpdate).toHaveBeenCalledTimes(1)
  })

  it('disables the button while the update is processed', () => {
    inTheme(<PwaStatus pwa={pwa({ update: 'updating' })} />)
    expect(screen.getByRole('button', { name: 'Actualizar' })).toBeDisabled()
  })

  it('asks to close other tabs and allows a retry', () => {
    inTheme(<PwaStatus pwa={pwa({ update: 'close-others' })} />)
    expect(screen.getByText(/Cierra las otras pestañas de Rutas Duitama/)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Actualizar' })).toBeEnabled()
  })

  it('follows the active language', () => {
    act(() => setLang('en'))
    inTheme(<PwaStatus pwa={pwa({ online: false, update: 'available' })} />)
    expect(screen.getByRole('button', { name: 'Update' })).toBeVisible()
    expect(screen.getByText(/Offline/)).toBeVisible()
  })
})
