
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import fs from 'node:fs'
import path from 'path'
import { applyDevEmulatorCsp } from './src/utils/devEmulatorCsp.js'

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, __dirname, '')
  let emulatorConfig = {}
  try {
    const rawFirebaseJson = fs.readFileSync(path.resolve(__dirname, './firebase.json'), 'utf8')
    emulatorConfig = JSON.parse(rawFirebaseJson)?.emulators || {}
  } catch {
    emulatorConfig = {}
  }

  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'civic-connect-dev-emulator-csp',
        transformIndexHtml(html) {
          return applyDevEmulatorCsp(html, {
            isDevServer: command === 'serve',
            useEmulators: env.VITE_USE_EMULATORS === 'true',
            emulators: emulatorConfig,
          })
        },
      },
      VitePWA({
      registerType: 'prompt',
      manifest: false,
      includeAssets: ['favicon.svg', 'icons/*.png', 'manifest.webmanifest'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        globIgnores: ['**/node_modules/**/*', 'firebase-messaging-sw.js', 'sw-offline-sync.js'],
        importScripts: ['/sw-offline-sync.js'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/__\//],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/[a-c]\.tile\.openstreetmap\.org\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'osm-map-tiles',
              expiration: {
                maxEntries: 250,
                maxAgeSeconds: 60 * 60 * 24 * 7,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /^https:\/\/firestore\.googleapis\.com\/.*/i,
            handler: 'NetworkOnly',
            options: {
              backgroundSync: {
                name: 'civic-connect-firestore-bg-sync',
                options: {
                  maxRetentionTime: 24 * 60,
                },
              },
            },
          },
          {
            urlPattern: /^https:\/\/firebasestorage\.googleapis\.com\/.*/i,
            handler: 'NetworkOnly',
            options: {
              backgroundSync: {
                name: 'civic-connect-storage-bg-sync',
                options: {
                  maxRetentionTime: 24 * 60,
                },
              },
            },
          },
        ],
      },
    }),
  ],

  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },

  build: {
    rolldownOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            // Keep the heat plugin separate so it loads after Leaflet.
            if (id.includes('leaflet.heat')) {
              return 'vendor-leaflet-heat'
            }

            if (id.includes('leaflet')) {
              return 'vendor-leaflet'
            }

            if (id.includes('firebase')) {
              return 'vendor-firebase'
            }

            if (id.includes('framer-motion')) {
              return 'vendor-motion'
            }

            if (id.includes('lucide-react')) {
              return 'vendor-icons'
            }

            if (
              id.includes('@radix-ui') ||
              id.includes('class-variance-authority') ||
              id.includes('clsx') ||
              id.includes('tailwind-merge')
            ) {
              return 'vendor-ui'
            }
          }
        },
      },
    },
  },
  }
})
