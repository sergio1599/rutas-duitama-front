import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { pwaBuild } from './scripts/pwa-build'

export default defineConfig(({ command, mode }) => ({
  plugins: [react(), pwaBuild()],
  server: {
    proxy: { '/api/v1': 'http://127.0.0.1:8000' },
  },
  define: command === 'serve' && mode === 'development' ? {
    'import.meta.env.VITE_GOOGLE_PLACES_KEY': JSON.stringify(
      loadEnv(mode, process.cwd(), 'VITE_').VITE_GOOGLE_PLACES_KEY ||
      loadEnv(mode, process.cwd(), 'GOOGLE_MAPS_DEMO_KEY').GOOGLE_MAPS_DEMO_KEY || '',
    ),
  } : undefined,
}))
