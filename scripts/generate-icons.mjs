// Renders the app icons from public/buseta.svg with Playwright's Chromium.
// Run after changing the logo: node scripts/generate-icons.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { chromium } from '@playwright/test'

const svg = readFileSync(new URL('../public/buseta.svg', import.meta.url))
const logo = `data:image/svg+xml;base64,${svg.toString('base64')}`
// Black tile like iOS dark-mode icons: a soft graphite-to-black gradient with a white glyph.
const background = 'linear-gradient(180deg, #2c2c2e 0%, #000000 100%)'
const glyph = '#ffffff'
// Maskable icons keep the logo inside the 80% safe circle (logo ≤ 60% of the side).
const icons = [
  { file: 'icon-192.png', size: 192, logo: 0.72, radius: 0.2 },
  { file: 'icon-512.png', size: 512, logo: 0.72, radius: 0.2 },
  { file: 'icon-maskable-512.png', size: 512, logo: 0.56, radius: 0 },
  { file: 'apple-touch-icon.png', size: 180, logo: 0.68, radius: 0 },
]

const out = new URL('../public/icons/', import.meta.url)
mkdirSync(out, { recursive: true })
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 })
  for (const icon of icons) {
    await page.setViewportSize({ width: icon.size, height: icon.size })
    await page.setContent(`<html><body style="margin:0;background:transparent">
      <div style="width:${icon.size}px;height:${icon.size}px;display:grid;place-items:center;background:${background};border-radius:${icon.radius * icon.size}px">
        <!-- Hidden copy only to wait until the SVG is decoded; the glyph is the masked span. -->
        <img src="${logo}" style="width:${icon.logo * 100}%;height:${icon.logo * 100}%;display:none">
        <span style="width:${icon.logo * 100}%;height:${icon.logo * 100}%;background:${glyph};-webkit-mask:url('${logo}') center/contain no-repeat;mask:url('${logo}') center/contain no-repeat"></span>
      </div></body></html>`)
    await page.locator('img').evaluate(image => image.decode())
    writeFileSync(new URL(icon.file, out), await page.screenshot({ omitBackground: true }))
  }
} finally {
  await browser.close()
}
