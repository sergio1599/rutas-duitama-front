import type { Page } from '@playwright/test'

export async function selectMode(page: Page, name: 'Planear viaje' | 'Explorar rutas', keyboard = false) {
  const menu = page.getByRole('button', { name: 'Menú de navegación' })
  if (await menu.isVisible() && await menu.getAttribute('aria-expanded') === 'false') {
    if (keyboard) await menu.press('Enter')
    else await menu.click()
  }
  const option = page.getByRole('button', { name, exact: true })
  if (keyboard) await option.press('Enter')
  else await option.click()
}
