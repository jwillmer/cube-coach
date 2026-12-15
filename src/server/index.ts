// Cube Coach relay + MCP server. Optional: the page works without it (docs/adr/0002).
// Env: PORT (default 8134), STATIC_DIR (serve the built page too, SPA fallback;
// --page = STATIC_DIR=dist).
import { serve } from '@hono/node-server';
import { initCube } from '@shared/cube';
import { createApp } from './app';

await initCube();

const port = Number(process.env.PORT ?? 8134);
const staticDir = process.env.STATIC_DIR || (process.argv.includes('--page') ? 'dist' : undefined);
const { app, relay } = createApp({ staticDir });

setInterval(() => relay.sweep(), 60_000).unref();

serve({ fetch: app.fetch, port, hostname: '0.0.0.0' }, (info) => {
  console.log(
    `cube-coach server on :${info.port} (relay + MCP${staticDir ? `, page from ${staticDir}` : ''})`,
  );
});
