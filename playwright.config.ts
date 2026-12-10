import { defineConfig } from '@playwright/test'

const node = JSON.stringify(process.execPath)
export default defineConfig({
  testDir: './e2e', testIgnore: 'pwa.spec.ts', fullyParallel: false, workers: 1,
  use: { baseURL: 'http://127.0.0.1:4175/piloto/', browserName: 'chromium', locale: 'es-CO', trace: 'retain-on-failure', serviceWorkers: 'block' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    // Test build overrides inherited env/.env.local without changing user configuration.
    env: {
      VITE_API_BASE_URL: 'https://api.planner.test/',
      VITE_TILE_URL: 'https://tiles.a3.test/{z}/{x}/{y}.png',
      VITE_TILE_ATTRIBUTION: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    },
    command: `${node} node_modules/vite/bin/vite.js build --base=/piloto/ --outDir=dist-e2e && ${node} node_modules/vite/bin/vite.js preview --base=/piloto/ --outDir=dist-e2e --host 127.0.0.1 --port 4175 --strictPort`,
    url: 'http://127.0.0.1:4175/piloto/', reuseExistingServer: false, timeout: 60000,
  },
})
