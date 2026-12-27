import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Rutas relativas: el mismo build sirve en cualquier subcarpeta de GitHub Pages.
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['marca.svg', 'icono.svg', 'icono-32.png', 'icono-apple.png'],
      manifest: {
        name: 'DOMI por AKORA',
        short_name: 'DOMI',
        description: 'Domicilios en Popayán',
        lang: 'es-CO',
        start_url: './',
        display: 'standalone',
        background_color: '#F7F9FC',
        theme_color: '#1553B7',
        icons: [
          { src: 'icono-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icono-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icono-mascara.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      // Solo recursos propios de la aplicación; las teselas del mapa no se guardan.
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'], globIgnores: ['carga/**'], maximumFileSizeToCacheInBytes: 4_000_000 },
    }),
  ],
  test: { include: ['pruebas/**/*.test.ts'] },
})
