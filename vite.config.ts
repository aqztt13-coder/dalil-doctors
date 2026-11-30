import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const projectRoot = process.cwd();

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'maps/basra.pmtiles',
          'maps/basra-style.json',
          'maps/rtl-text-plugin.js',
          'maps/maplibre-gl-worker.mjs',
          'maps/attribution.txt',
          'maps/sprites/light.json',
          'maps/sprites/light.png',
          'maps/sprites/light@2x.json',
          'maps/sprites/light@2x.png',
        ],
        manifest: {
          id: '/',
          name: 'دليل عيادات البصرة — Basra Medical Directory',
          short_name: 'عيادات البصرة',
          description:
            'دليلك الطبي الشامل للوصول إلى الأطباء والعيادات والمستشفيات والصيدليات والمختبرات في البصرة بدون إنترنت.',
          lang: 'ar',
          dir: 'rtl',
          theme_color: '#102A43',
          background_color: '#102A43',
          display: 'standalone',
          orientation: 'portrait-primary',
          start_url: '/',
          scope: '/',
          categories: ['medical', 'health', 'utilities'],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          // 100% offline precaching of all local app shell assets, fonts, JSON data, PMTiles, PBF glyphs, sprites, and MapLibre worker
          globPatterns: ['**/*.{js,mjs,css,html,ico,png,svg,woff,woff2,json,pmtiles,pbf,txt}'],
          maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          runtimeCaching: [
            {
              // Same-origin local PMTiles archive with HTTP Range (206) support offline
              urlPattern: ({ url, sameOrigin }) =>
                sameOrigin && url.pathname.endsWith('.pmtiles'),
              handler: 'CacheFirst',
              options: {
                cacheName: 'basra-offline-pmtiles-v1',
                rangeRequests: true,
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            {
              // Same-origin local map style, PBF fonts, sprites, and RTL text plugin
              urlPattern: ({ url, sameOrigin }) =>
                sameOrigin && url.pathname.startsWith('/maps/'),
              handler: 'CacheFirst',
              options: {
                cacheName: 'basra-offline-map-assets-v1',
                cacheableResponse: {
                  statuses: [200],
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
      // Copies src/assets into dist/ so root-relative URLs still resolve in production builds.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(projectRoot, 'dist');
          const srcAssets = path.resolve(projectRoot, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': projectRoot,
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
