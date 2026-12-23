import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { pages, titleFor } from './shared/pages.js'
import { resolve } from 'node:path'
export default defineConfig({
  root: resolve('client'),
  plugins: [
    react(),
    {
      name: 'match-pages',
      enforce: 'post',
      generateBundle(options, bundle) {
        const home = bundle['index.html']
        if (!home) this.error('Missing index page')
        const commit = process.env.VERCEL_GIT_COMMIT_SHA
        if (/^[0-9a-f]{40}$/.test(commit || ''))
          this.emitFile({ type: 'asset', fileName: 'release.json', source: JSON.stringify({ commit }) })
        for (const name of Object.keys(pages)) {
          const source = String(home.source).replace(
            /<title>.*?<\/title>/,
            '<title>' + titleFor(name) + '</title>',
          )
          this.emitFile({ type: 'asset', fileName: name + '.html', source })
        }
      },
    },
  ],
  build: { outDir: resolve('dist'), emptyOutDir: true },
  test: { root: resolve('.'), include: ['test/**/*.test.js'], testTimeout: 15000 },
})
