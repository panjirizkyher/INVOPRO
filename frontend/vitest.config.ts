import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// Separate vitest config to avoid type conflicts with vite's UserConfig.
export default defineConfig({
  plugins: [react()],
  esbuild: { jsx: 'automatic' },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    css: false,
  },
})
