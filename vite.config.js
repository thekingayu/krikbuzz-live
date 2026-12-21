import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
export default defineConfig({
  root: resolve('client'),
  plugins: [react()],
  build: { outDir: resolve('dist'), emptyOutDir: true },
  test: { root: resolve('.'), include: ['test/**/*.test.js'], testTimeout: 15000 },
})
