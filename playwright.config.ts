import { defineConfig } from '@playwright/test'

const node = JSON.stringify(process.execPath)
export default defineConfig({
  testDir: './e2e', fullyParallel: false, workers: 1,
  use: { baseURL: 'http://127.0.0.1:4175/piloto/', browserName: 'chromium', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: `${node} node_modules/vite/bin/vite.js build --base=/piloto/ && ${node} node_modules/vite/bin/vite.js preview --base=/piloto/ --host 127.0.0.1 --port 4175 --strictPort`,
    url: 'http://127.0.0.1:4175/piloto/', reuseExistingServer: false, timeout: 60000,
  },
})
