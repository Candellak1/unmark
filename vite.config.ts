import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: './',
  // Discover worker-only dependencies before a user selects files.
  optimizeDeps: { include: ['@xmldom/xmldom', 'fflate'] },
  build: { assetsInlineLimit: 65536 },
})
