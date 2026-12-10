import { expect, test } from '@playwright/test'

test('manifest stays within the deployment base', async ({ page, request }) => {
  await page.goto('./')
  const href = await page.locator('link[rel="manifest"]').getAttribute('href', { timeout: 3000 })
  const url = new URL(href!, page.url())
  const response = await request.get(url.href)
  expect(response.ok()).toBe(true)
  expect(response.headers()['content-type']).toMatch(/manifest\+json|application\/json/)
  const manifest = await response.json()
  expect(manifest.display).toBe('standalone')
  for (const value of [manifest.id, manifest.start_url, manifest.scope]) {
    expect(new URL(value, url)).toEqual(new URL('./', page.url()))
  }
  expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(['192x192', '512x512', '512x512'])
  for (const icon of manifest.icons) {
    const iconUrl = new URL(icon.src, url)
    expect(iconUrl.href.startsWith(page.url())).toBe(true)
    const image = await request.get(iconUrl.href)
    expect(image.headers()['content-type']).toContain('image/png')
  }
  expect(manifest.icons.map((icon: { purpose?: string }) => icon.purpose ?? 'any')).toEqual(['any', 'any', 'maskable'])
  const touchHref = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href')
  const touchUrl = new URL(touchHref!, page.url())
  expect(touchUrl.href.startsWith(page.url())).toBe(true)
  expect((await request.get(touchUrl.href)).headers()['content-type']).toContain('image/png')
})
