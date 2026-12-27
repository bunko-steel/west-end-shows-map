import fs from 'node:fs'
import { defineConfig, minifySync } from 'vite'
import react from '@vitejs/plugin-react'

/** Copies shared/pageGuard.js into every HTML page: it can't be a file itself. */
const pageGuard = {
  name: 'page-guard',
  transformIndexHtml: {
    order: 'post',
    handler(html) {
      const file = new URL('./src/shared/pageGuard.js', import.meta.url)
      const { code } = minifySync('pageGuard.js', fs.readFileSync(file, 'utf-8'))
      // After the charset, which has to be near the top.
      const charset = '<meta charset="UTF-8" />'
      return html
        .replace(charset, () => `${charset}\n    <script>${code}</script>`)
        .replaceAll(
          '<link rel="stylesheet" crossorigin',
          '<link rel="stylesheet" data-page-style crossorigin'
        )
    },
  },
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), pageGuard],
  // The map's worker loads each theme's style only when it is chosen.
  worker: { format: 'es' },
  build: {
    rolldownOptions: {
      input: { map: 'index.html', credits: 'credits.html' },
    },
  },
})
