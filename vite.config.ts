import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { execSync } from 'node:child_process';

/** Shown in Settings so a user can check they run the latest build (e.g. after an app update). */
function appVersion(): string {
  let commit = 'dev';
  try {
    commit = execSync('git rev-parse --short HEAD').toString().trim();
  } catch {
    // Not a git checkout: keep 'dev'.
  }
  const built = new Date().toISOString().slice(0, 16).replace('T', ' ');
  return `${commit} · ${built} UTC`;
}

/** Where the page is served: '/' by default, '/cube-coach/' on GitHub Pages (BASE_PATH). */
const base = process.env.BASE_PATH ?? '/';

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(appVersion()) },
  plugins: [
    react(),
    tailwindcss(),
    // Installable app: manifest + a generated service worker that precaches the built page so it
    // opens offline. The relay and MCP endpoints are live data and never go through the cache.
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false, // registered from src/web/main.tsx (auto-reload on update)
      includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'icon.svg'],
      manifest: {
        id: base,
        name: 'Cube Coach',
        short_name: 'Cube Coach',
        description: 'A friendly coach that teaches beginners to solve the Rubik\'s cube, step by step.',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'any',
        theme_color: '#e9edf5',
        background_color: '#e9edf5',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff,woff2,webmanifest}'],
        // The three.js chunk is about 1 MB; precache it too so the cube renders offline.
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallback: `${base}index.html`,
        // Not the app: the server's routes, and the docs published next to the page.
        navigateFallbackDenylist: [/^\/relay\//, /^\/mcp/, /^\/healthz/, new RegExp(`^${base}docs/`)],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          { urlPattern: ({ url }) => /^\/(relay|mcp)/.test(url.pathname), handler: 'NetworkOnly' },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('./src/shared', import.meta.url)),
    },
  },
  build: {
    // Vite's preload helper touches `document`, which does not exist inside cubing.js's search
    // worker. Only preload for imports made by the page itself; chunks loaded from other chunks
    // (cubing.js internals, some of which run in the worker) load without preload hints.
    modulePreload: {
      resolveDependencies: (_file, deps, { hostId, hostType }) =>
        hostType === 'html' || /^assets\/index-/.test(hostId) ? deps : [],
    },
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            // cubing.js runs its scramble search in a module worker. The worker's chunks must not
            // import the app's main chunk (it would run the whole page there and fail), so the
            // preload helper and the cubing.js code the page loads up front get their own chunks.
            { name: 'preload-helper', test: /vite\/preload-helper/ },
            { name: 'cubing', test: /node_modules[\\/]cubing[\\/]/, tags: ['$initial'] },
            // Big, rarely changing libraries in their own chunks so they stay cached.
            { name: 'three', test: /node_modules[\\/](three|@react-three)[\\/]/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/relay': 'http://127.0.0.1:8134',
      '/mcp': 'http://127.0.0.1:8134',
    },
  },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    environment: 'node',
    testTimeout: 30000,
  },
});
