import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'icon.svg'],
        manifest: {
          id: './',
          name: 'Marina Nights — Greater Chennai',
          short_name: 'MarinaNights',
          description:
            'A realistic 3D open-world driving and exploration game set across Greater Chennai.',
          theme_color: '#060a10',
          background_color: '#060a10',
          display: 'standalone',
          orientation: 'any',
          start_url: './',
          scope: './',
          categories: ['games', 'entertainment'],
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,json,bin,geojson,woff2}'],
          globIgnores: [
            '**/geo/raw_osm_*.json',
            '**/geo/chennai_wards.geojson',
            '**/geo/chennai_zones.geojson',
            '**/assets/aistudio/**',
            '**/*.md',
          ],
          runtimeCaching: [
            {
              urlPattern: /\/geo\/.*\.(bin|json|geojson)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'marina-chennai-geo',
                expiration: {
                  maxEntries: 30,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/models\/.*\.glb$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'marina-3d-models',
                expiration: {
                  maxEntries: 240,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/audio\/.*\.(ogg|mp3|wav)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'marina-audio',
                expiration: {
                  maxEntries: 40,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/textures\/macro\/.*\.(png|jpg|webp|ktx2)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'marina-macro-textures',
                expiration: {
                  maxEntries: 40,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /\/fonts\/.*\.(woff2?|ttf|otf)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'marina-local-fonts',
                expiration: {
                  maxEntries: 16,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'three',
        'three/addons/postprocessing/Pass.js',
      ],
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id: string): string | undefined {
            if (id.includes('node_modules/three/')) {
              return 'vendor-three';
            }
            if (
              id.includes('node_modules/react/') ||
              id.includes('node_modules/react-dom/') ||
              id.includes('node_modules/lucide-react/') ||
              id.includes('node_modules/motion/')
            ) {
              return 'vendor-react';
            }
            if (
              id.includes('/src/game/render/chennaiGeoRenderer') ||
              id.includes('/src/game/world/')
            ) {
              return 'game-geo';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
