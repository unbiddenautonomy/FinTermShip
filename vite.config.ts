import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  // Absolute, so the app's own scripts are asked for at the root wherever it is opened. Relative
  // asset paths break any address with more than one segment, such as a mock round
  // (/mock/Mental%20maths): the browser would ask for /mock/assets/…, the single-page fallback
  // would answer with index.html, and the page would stay blank.
  base: '/',
  plugins: [react()],
  test: {
    // Every term card loaded, as the server would send them to a learner who has reached them all.
    setupFiles: ['src/test/setup.ts'],
  },
  build: {
    rollupOptions: {
      output: {
        // Split what changes at different speeds, so a new release only
        // re-downloads the part that changed: React, the outline and other content, the mode data, and the app.
        // Term cards are not in the build at all: the server sends them.
        manualChunks(id) {
          if (id.includes('node_modules/react')) return 'react';
          if (id.includes('/src/data/careers.json')) return 'careers';
          if (id.includes('/src/data/modes/')) return 'modes';
          if (id.includes('/src/data/')) return 'content';
        },
      },
    },
    chunkSizeWarningLimit: 600,
  },
})
