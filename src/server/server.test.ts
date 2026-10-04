import { describe, expect, it } from 'vitest';
import { SOLVED, applyMoves } from '@shared/cube';
import { solveBeginner } from '@shared/solver';
import { createApp } from './app';
import { Relay, type RelayMessage, type Report } from './relay';
import { ToolError, asciiNet, createHandlers, progress } from './tools';

const LINK = 'test-link-1';
const names = { U: 'yellow', R: 'red', F: 'blue', D: 'white', L: 'orange', B: 'green' };
const report = (facelets = SOLVED, extra: Partial<Report> = {}): Report => ({
  facelets,
  colourNames: names,
  startFace: 'D',
  lang: 'en',
  pattern: null,
  ...extra,
});

function connected(relay = new Relay()) {
  const got: RelayMessage[] = [];
  const unsubscribe = relay.subscribe(LINK, (m) => got.push(m));
  return { relay, got, unsubscribe, h: createHandlers(relay) };
}

const solverReady = (() => {
  try {
    solveBeginner(SOLVED);
    return true;
  } catch {
    return false;
  }
})();

describe('relay over HTTP', () => {
  it('rejects bad link codes', async () => {
    const { app } = createApp();
    for (const bad of ['short', 'UPPERCASE1', 'has_underscore', 'a'.repeat(33)]) {
      expect((await app.request(`/relay/${bad}/events`)).status).toBe(400);
      expect((await app.request(`/relay/${bad}/report`, { method: 'POST', body: '{}' })).status).toBe(400);
    }
    expect((await app.request('/mcp', { method: 'POST', body: '{}' })).status).toBe(400);
  });

  it('rejects invalid reports and too-large bodies', async () => {
    const { app } = createApp();
    const post = (body: string) =>
      app.request(`/relay/${LINK}/report`, { method: 'POST', body, headers: { 'content-type': 'application/json' } });
    expect((await post(JSON.stringify({ facelets: 'nope' }))).status).toBe(400);
    expect((await post('x'.repeat(70_000))).status).toBe(413);
  });

  it('round-trips a report and pushes a state to the open page', async () => {
    const { app, relay } = createApp();
    const ac = new AbortController();
    const res = await app.request(`/relay/${LINK}/events`, { signal: ac.signal });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/event-stream');
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    expect(dec.decode((await reader.read()).value)).toContain(': connected');

    const scrambled = applyMoves(SOLVED, "R U R' U'");
    const post = await app.request(`/relay/${LINK}/report`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(report(scrambled)),
    });
    expect(post.status).toBe(204);
    expect(relay.latest(LINK)?.facelets).toBe(scrambled);

    createHandlers(relay).set_state(LINK, { scramble: 'R' });
    const chunk = dec.decode((await reader.read()).value);
    expect(chunk).toBe(`data: ${JSON.stringify({ type: 'state', facelets: applyMoves(SOLVED, 'R') })}\n\n`);

    await reader.cancel();
    ac.abort();
    expect(relay.connectedPages(LINK)).toBe(0);
  });

  it('answers MCP initialize and tools/list', async () => {
    const { app } = createApp();
    const res = await app.request(`/mcp?link=${LINK}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { result: { tools: { name: string }[] } };
    expect(json.result.tools.map((t) => t.name).sort()).toEqual(
      ['apply_moves', 'find_pattern', 'get_state', 'publish_pattern', 'set_colours', 'set_focus', 'set_state', 'solve_beginner', 'verify'].sort(),
    );
  });
});

describe('relay store', () => {
  it('latest = most recently changed device; an unchanged re-report does not win', () => {
    let t = 0;
    const relay = new Relay({ now: () => t });
    t = 1;
    relay.report(LINK, report(SOLVED, { clientId: 'phone' }));
    t = 2;
    relay.report(LINK, report(applyMoves(SOLVED, 'R'), { clientId: 'laptop' }));
    t = 3;
    relay.report(LINK, report(SOLVED, { clientId: 'phone' })); // reconnect, same cube
    expect(relay.latest(LINK)?.facelets).toBe(applyMoves(SOLVED, 'R'));
  });

  it('drops idle links and caps the number of links', () => {
    let t = 0;
    const relay = new Relay({ now: () => t, maxLinks: 2, idleTtlMs: 100 });
    relay.report('link-aaaaaa', report());
    relay.report('link-bbbbbb', report());
    relay.report('link-cccccc', report()); // evicts the oldest idle link
    expect(relay.size).toBe(2);
    expect(relay.latest('link-aaaaaa')).toBeNull();
    t = 1000;
    relay.sweep();
    expect(relay.size).toBe(0);
  });
});

describe('MCP tool handlers', () => {
  it('says when no page is connected', () => {
    const h = createHandlers(new Relay());
    expect(() => h.get_state(LINK)).toThrow(/No page is connected for link test-link-1/);
  });

  it('gives the AI a pairing link when no page is connected', () => {
    const h = createHandlers(new Relay(), { pageUrl: 'https://cube.example' });
    expect(() => h.get_state(LINK)).toThrow('https://cube.example/#link=test-link-1');
  });

  it('get_state shows colours, net and the next stage', () => {
    const { relay, h } = connected();
    relay.report(LINK, report(applyMoves(SOLVED, 'R U')));
    const text = h.get_state(LINK);
    expect(text).toContain('D = white (bottom centre)');
    expect(text).toContain('Start colour (first layer): white');
    expect(text).toContain('Next beginner stage:');
    expect(progress(SOLVED)).toEqual({ reached: 'solved', next: null });
    expect(asciiNet(SOLVED).split('\n')).toHaveLength(9);
  });

  it('set_state validates and pushes; apply_moves applies to the current cube', () => {
    const { relay, got, h } = connected();
    relay.report(LINK, report());
    expect(() => h.set_state(LINK, { facelets: 'U'.repeat(54) })).toThrow(ToolError);
    h.apply_moves(LINK, { moves: 'R' });
    h.apply_moves(LINK, { moves: "R'" });
    expect(got).toEqual([
      { type: 'state', facelets: applyMoves(SOLVED, 'R') },
      { type: 'state', facelets: SOLVED },
    ]);
    expect(() => h.apply_moves(LINK, { moves: 'Q7' })).toThrow(/Cannot read the moves/);
  });

  it('verify reports whether a goal is reached', () => {
    const { relay, h } = connected();
    relay.report(LINK, report(applyMoves(SOLVED, "R U R' U'")));
    expect(h.verify(LINK, { moves: "U R U' R'", goal: 'solved' })).toContain('REACHED');
    expect(h.verify(LINK, { moves: 'U', goal: 'solved' })).toContain('NOT reached');
  });

  it('publish_pattern pushes a verified pattern and rejects a wrong one', () => {
    const { relay, got, h } = connected();
    relay.report(LINK, report(applyMoves(SOLVED, "R U R' U'")));
    const base = { name: 'Undo', stage: 'corners' as const, goal: 'solved' as const, focus: [] };

    expect(() =>
      h.publish_pattern(LINK, { pattern: { ...base, steps: [{ title: 'Wrong', moves: 'U R', explain: 'x' }] } }),
    ).toThrow(/Pattern rejected: Playing all steps does not reach the goal/);
    expect(got).toHaveLength(0);

    const text = h.publish_pattern(LINK, {
      pattern: { ...base, steps: [{ title: 'Back', moves: "U R U' R'", explain: 'Undo it.' }] },
    });
    expect(text).toContain('verified');
    expect(got).toHaveLength(1);
    const msg = got[0]!;
    expect(msg.type).toBe('pattern');
    if (msg.type === 'pattern') {
      expect(msg.pattern.source).toBe('ai');
      expect(msg.pattern.id).toMatch(/^ai\/\d+$/);
      expect(msg.pattern.start).toBe(applyMoves(SOLVED, "R U R' U'"));
    }
  });

  it('set_focus pushes pieces', () => {
    const { got, h } = connected();
    h.set_focus(LINK, { pieces: ['FR', 'DRF'] });
    expect(got).toEqual([{ type: 'focus', pieces: ['FR', 'DRF'] }]);
  });

  it('set_colours validates its input', () => {
    const { relay, got, h } = connected();
    relay.report(LINK, report(SOLVED, { colours: { U: '#ffd23f', R: '#ff7a1a', F: '#16a35a', D: '#f4f5f7', L: '#d42d3c', B: '#1f5fd1' } }));
    expect(() => h.set_colours(LINK, { colours: { D: 'green' } })).toThrow(/hex colour/);
    expect(() => h.set_colours(LINK, { body: '#12345' })).toThrow(/hex colour/);
    expect(() => h.set_colours(LINK, { colours: { U: '#123', D: '#112233' } })).toThrow(/U and D would both be #112233/);
    // Merged with the page's current colours: D would match U.
    expect(() => h.set_colours(LINK, { colours: { D: '#FFD23F' } })).toThrow(/every face needs its own colour/);
    expect(() => h.set_colours(LINK, { names: { D: 'a really very long colour name' } })).toThrow(/too long/);
    expect(() => h.set_colours(LINK, { names: { D: '  ' } })).toThrow(/empty/);
    expect(() => h.set_colours(LINK, {})).toThrow(/Nothing to change/);
    expect(got).toHaveLength(0);
    expect(() => createHandlers(new Relay()).set_colours(LINK, { preset: 'neon' })).toThrow(/No page is connected/);
  });

  it('set_colours pushes the colour scheme', () => {
    const { got, h } = connected();
    const text = h.set_colours(LINK, {
      preset: 'neon',
      colours: { D: '#3E5', U: '#a259ff' },
      names: { D: 'neon green' },
      body: '#111',
      startFace: 'D',
    });
    expect(text).toContain('sent to 1 open page');
    expect(got).toEqual([
      { type: 'colours', preset: 'neon', colours: { D: '#33ee55', U: '#a259ff' }, names: { D: 'neon green' }, body: '#111111', startFace: 'D' },
    ]);
  });

  it('get_state shows hex colours, preset and body when the page reports them', () => {
    const { relay, h } = connected();
    relay.report(LINK, report(SOLVED, { colours: { U: '#a259ff', R: '#ffe14d', F: '#ff8c1a', D: '#39e75f', L: '#2fa8ff', B: '#ff4fb8' }, body: '#111111', preset: 'custom' }));
    const text = h.get_state(LINK);
    expect(text).toContain('D = white #39e75f (bottom centre)');
    expect(text).toContain('Colour preset: custom (user-defined colours). Cube body: #111111.');
  });

  it('find_pattern answers even with no matching pattern', () => {
    const { relay, h } = connected();
    relay.report(LINK, report(applyMoves(SOLVED, 'R')));
    expect(typeof h.find_pattern(LINK, {})).toBe('string');
  });

  it.skipIf(!solverReady)('solve_beginner returns stages that solve the cube', () => {
    const { relay, h } = connected();
    relay.report(LINK, report(applyMoves(SOLVED, "R U R' U' F2 D L'")));
    const text = h.solve_beginner(LINK, {});
    expect(text).toContain("Beginner's-method solution");
  });

  it.skipIf(solverReady)('solve_beginner turns a solver failure into a tool error', () => {
    const { relay, h } = connected();
    relay.report(LINK, report(applyMoves(SOLVED, 'R')));
    expect(() => h.solve_beginner(LINK, {})).toThrow(ToolError);
  });
});

describe('static page serving', () => {
  it('serves the PWA files uncached and hashed assets immutable', async () => {
    const { mkdtemp, mkdir, writeFile } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = await mkdtemp(join(tmpdir(), 'cube-coach-static-'));
    await mkdir(join(dir, 'assets'));
    await writeFile(join(dir, 'index.html'), '<!doctype html><title>t</title>');
    await writeFile(join(dir, 'sw.js'), '//sw');
    await writeFile(join(dir, 'registerSW.js'), '//reg');
    await writeFile(join(dir, 'manifest.webmanifest'), '{}');
    await writeFile(join(dir, 'assets', 'index-abc123.js'), '//js');
    const { app } = createApp({ staticDir: dir });

    for (const path of ['/sw.js', '/registerSW.js', '/manifest.webmanifest', '/', '/some/route']) {
      const res = await app.request(path);
      expect(res.status, path).toBe(200);
      expect(res.headers.get('cache-control'), path).toBe('no-cache');
    }
    expect((await app.request('/manifest.webmanifest')).headers.get('content-type')).toContain('application/manifest+json');
    expect((await app.request('/assets/index-abc123.js')).headers.get('cache-control')).toContain('immutable');
  });
});
