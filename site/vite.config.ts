import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

const root = fileURLToPath(new URL('.', import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        home: resolve(root, 'index.html'),
        about: resolve(root, 'about/index.html'),
        dashboard: resolve(root, 'dashboard/index.html'),
        archive: resolve(root, 'archive/index.html'),
        diamondHands: resolve(root, 'shows/501-diamond-hands/index.html'),
        districtDailyDose: resolve(root, 'shows/district-daily-dose/index.html'),
        rarelyMakeHistory: resolve(root, 'shows/rarely-make-history/index.html'),
        unsuspectedKillers: resolve(root, 'shows/unsuspected-killers/index.html'),
        goingRate: resolve(root, 'shows/the-going-rate/index.html'),
        fourSeasonParenting: resolve(root, 'shows/four-season-parenting/index.html'),
        upload: resolve(root, 'upload/index.html'),
      },
    },
  },
})
