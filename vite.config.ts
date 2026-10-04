import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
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
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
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
