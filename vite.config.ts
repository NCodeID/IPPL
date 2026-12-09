import { fileURLToPath, URL } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const backend = 'http://localhost:8000'

function immutableAssetsCache(): Plugin {
  return {
    name: 'immutable-assets-cache',
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url ?? ''
        if (url.startsWith('/assets/')) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
        } else if (url === '/' || url === '/index.html') {
          res.setHeader('Cache-Control', 'no-cache')
        }
        next()
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), immutableAssetsCache()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined
          if (
            id.includes('/node_modules/react/') ||
            id.includes('/node_modules/react-dom/') ||
            id.includes('/node_modules/react-router-dom/') ||
            id.includes('/node_modules/react-router/') ||
            id.includes('/node_modules/scheduler/')
          ) {
            return 'vendor-react'
          }
          if (
            id.includes('/node_modules/react-hook-form/') ||
            id.includes('/node_modules/@hookform/resolvers/') ||
            id.includes('/node_modules/zod/')
          ) {
            return 'vendor-forms'
          }
          if (id.includes('/node_modules/axios/')) {
            return 'vendor-http'
          }
          return undefined
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: backend, changeOrigin: true },
      '/sanctum': { target: backend, changeOrigin: true },
    },
  },
})
