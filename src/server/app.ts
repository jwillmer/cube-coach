// HTTP app: relay endpoints, MCP endpoint and (optionally) the built page.
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { compress } from 'hono/compress';
import { handleMcpRequest } from './mcp';
import { Relay, RelayFullError, type RelayMessage, ReportSchema, isLinkCode } from './relay';

export interface AppOptions {
  relay?: Relay;
  staticDir?: string;
  keepAliveMs?: number;
}

const MAX_BODY = 64 * 1024;
const NO_CACHE = /^\/((sw\.js|registerSW\.js|workbox-[^/]+\.js|manifest\.webmanifest|index\.html)?)$/;
const limit = bodyLimit({
  maxSize: MAX_BODY,
  onError: (c) => c.json({ error: 'Request body too large.' }, 413),
});

const badLink = { error: 'Link codes are 6–32 characters: lower-case letters, digits and "-".' };

export function createApp(opts: AppOptions = {}) {
  const relay = opts.relay ?? new Relay();
  const keepAliveMs = opts.keepAliveMs ?? 20_000;
  const app = new Hono();

  app.get('/relay/:link/events', (c) => {
    const link = c.req.param('link');
    if (!isLinkCode(link)) return c.json(badLink, 400);

    const enc = new TextEncoder();
    let cleanup = () => {};
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const write = (s: string) => {
          try {
            controller.enqueue(enc.encode(s));
          } catch {
            cleanup();
          }
        };
        const send = (msg: RelayMessage) => write(`data: ${JSON.stringify(msg)}\n\n`);
        let unsubscribe: () => void;
        try {
          unsubscribe = relay.subscribe(link, send);
        } catch (e) {
          if (!(e instanceof RelayFullError)) throw e;
          write(`event: full\ndata: {}\n\n`);
          controller.close();
          return;
        }
        const timer = setInterval(() => write(': keepalive\n\n'), keepAliveMs);
        let done = false;
        cleanup = () => {
          if (done) return;
          done = true;
          clearInterval(timer);
          unsubscribe();
          try {
            controller.close();
          } catch {
            // already closed
          }
        };
        c.req.raw.signal?.addEventListener('abort', cleanup);
        write('retry: 3000\n: connected\n\n');
        // What the AI sent while the page was in the background, in order.
        for (const msg of relay.takeQueued(link)) send(msg);
      },
      cancel() {
        cleanup();
      },
    });
    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
  });

  app.post('/relay/:link/report', limit, async (c) => {
    const link = c.req.param('link');
    if (!isLinkCode(link)) return c.json(badLink, 400);
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'Body must be JSON.' }, 400);
    }
    const parsed = ReportSchema.safeParse(body);
    if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid report.' }, 400);
    try {
      relay.report(link, parsed.data);
    } catch (e) {
      if (e instanceof RelayFullError) return c.json({ error: e.message }, 503);
      throw e;
    }
    return c.body(null, 204);
  });

  app.all('/mcp', limit, async (c) => {
    const link = c.req.query('link');
    if (!isLinkCode(link)) {
      return c.json(
        {
          jsonrpc: '2.0',
          error: {
            code: -32602,
            message:
              'The MCP address needs your link code: /mcp?link=<code>. Copy the full address from "Connect your AI" on the Cube Coach page.',
          },
          id: null,
        },
        400,
      );
    }
    return handleMcpRequest(relay, link, c.req.raw);
  });

  app.get('/healthz', (c) => c.json({ ok: true }));

  if (opts.staticDir) {
    const root = resolve(opts.staticDir);
    // Only the page's files pass through here (the relay and MCP routes above answer first), so
    // compressing cannot buffer the event stream.
    app.use('/*', compress());
    // Built assets have a content hash in their name and never change.
    app.use('/assets/*', async (c, next) => {
      await next();
      if (c.res.ok) c.header('Cache-Control', 'public, max-age=31536000, immutable');
    });
    // The service worker, its registration script, the manifest and the page itself are
    // revalidated on every load, so an installed app picks up a new version promptly.
    app.use('/*', async (c, next) => {
      await next();
      if (c.res.ok && NO_CACHE.test(c.req.path)) c.header('Cache-Control', 'no-cache');
    });
    app.use('/*', serveStatic({ root }));
    let indexHtml: string | null = null;
    app.get('*', async (c) => {
      indexHtml ??= await readFile(join(root, 'index.html'), 'utf8');
      c.header('Cache-Control', 'no-cache');
      return c.html(indexHtml);
    });
  }

  return { app, relay };
}
