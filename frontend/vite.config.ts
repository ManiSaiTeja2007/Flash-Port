import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
// NOTE: The proxy below forwards /api/* to the Go backend during `npm run dev`.
// When running via `npm run preview` or served by the Go binary directly (port 8080),
// api.ts auto-detects the correct base URL, so no proxy is needed.
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('html5-qrcode')) {
              return 'html5-qrcode';
            }
            if (id.includes('lucide-react')) {
              return 'lucide';
            }
            return 'vendor';
          }
        },
      },
    },
  },
  server: {
    host: true,          // expose on all network interfaces (hotspot devices can reach it)
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
        secure: false,
      },
    },
  },
  preview: {
    host: true,          // expose on all interfaces for `npm run preview -- --host`
    port: 4173,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
        secure: false,
      },
    },
  },
})
