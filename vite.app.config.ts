// Build for the in-chat cube (MCP App): cube-app.html as ONE self-contained file in dist-app/,
// which the MCP server serves as the ui:// resource. The host renders it in a sandboxed iframe
// with no network, so everything (scripts, styles) is inlined. No PWA here.
import { fileURLToPath, URL } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

const src = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/**
 * CubeView's WebGL fallback (src/web/cube3d/NoWebGL.tsx) uses the page's i18n and settings.
 * The chat bundle swaps in its own fallback so it stays independent of the page's app state.
 */
function chatNoWebGL(): Plugin {
  const replacement = src('./src/chat/NoWebGL.tsx');
  return {
    name: 'cube-coach-chat-nowebgl',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source === './NoWebGL' && importer && /src[\\/]web[\\/]cube3d[\\/]CubeView\.tsx$/.test(importer)) return replacement;
      return null;
    },
  };
}

export default defineConfig({
  plugins: [chatNoWebGL(), react(), viteSingleFile()],
  publicDir: false,
  resolve: {
    alias: {
      '@shared': src('./src/shared'),
    },
  },
  build: {
    outDir: 'dist-app',
    emptyOutDir: true,
    chunkSizeWarningLimit: 4096,
    rolldownOptions: {
      input: src('./cube-app.html'),
    },
  },
});
