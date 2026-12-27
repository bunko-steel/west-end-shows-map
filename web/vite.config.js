import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // The map's worker loads each theme's style only when it is chosen.
  worker: { format: 'es' },
  build: {
    rolldownOptions: {
      input: { map: 'index.html', credits: 'credits.html' },
    },
  },
})
