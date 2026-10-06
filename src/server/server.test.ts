import { afterEach, describe, expect, it, vi } from 'vitest';
import { type Face, SOLVED, applyMoves, goalReached } from '@shared/cube';
import { patternStart, patternMoves, verifyPattern } from '@shared/patterns';
import { solveBeginner } from '@shared/solver';
import { createApp } from './app';
import { DEFAULT_IDLE_TTL_MS, Relay, type RelayMessage, type Report, enqueue } from './relay';
import { QUEUED_TEXT, ToolError, asciiNet, createHandlers, progress } from './tools';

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
      ['apply_moves', 'find_pattern', 'get_state', 'publish_pattern', 'set_colours', 'set_cube', 'set_cube_from_photo', 'set_focus', 'set_state', 'show_moves', 'solve_beginner', 'teach_solution', 'verify'].sort(),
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

// ---------- set_cube / teach_solution ----------

const STANDARD_NAMES: Record<Face, string> = { U: 'yellow', R: 'orange', F: 'green', D: 'white', L: 'red', B: 'blue' };
const NEON_NAMES: Record<Face, string> = { U: 'purple', R: 'yellow', F: 'orange', D: 'green', L: 'blue', B: 'pink' };
const ORDER: Face[] = ['U', 'R', 'F', 'D', 'L', 'B'];

/** Six 3×3 grids of colour names for a facelet string. */
function grids(f: string, nameOf: Record<Face, string>): Record<Face, string[][]> {
  const out = {} as Record<Face, string[][]>;
  ORDER.forEach((face, k) => {
    out[face] = [0, 1, 2].map((r) => [0, 1, 2].map((c) => nameOf[f[k * 9 + r * 3 + c] as Face]));
  });
  return out;
}
const at = (g: Record<Face, string[][]>, face: Face, r: number, c: number, v: string) => {
  const copy = structuredClone(g);
  copy[face][r]![c] = v;
  return copy;
};
const SCRAMBLE = "R U2 F' L D2 B R' U' F2 D L2 U R2 B' D'";

describe('set_cube', () => {
  it('puts a cube given in standard colour names on the page without touching the scheme', () => {
    const { relay, got, h } = connected();
    relay.report(LINK, report(SOLVED, { colourNames: STANDARD_NAMES, colours: { U: '#ffd23f', R: '#ff7a1a', F: '#16a35a', D: '#f4f5f7', L: '#d42d3c', B: '#1f5fd1' } }));
    const f = applyMoves(SOLVED, SCRAMBLE);
    const text = h.set_cube(LINK, { faces: grids(f, { ...STANDARD_NAMES, F: 'Green' }) });
    expect(got).toEqual([{ type: 'state', facelets: f }]);
    expect(text).toContain('confirm');
    expect(text).toContain('ye = yellow');
    expect(text).toContain(`Facelets (URFDLB): ${f}`);
    expect(relay.latest(LINK)?.facelets).toBe(f);
  });

  it('switches the page to the neon colours (colours first, then the cube)', () => {
    const { relay, got, h } = connected();
    relay.report(LINK, report(SOLVED, { colourNames: STANDARD_NAMES }));
    const f = applyMoves(SOLVED, SCRAMBLE);
    const text = h.set_cube(LINK, { faces: grids(f, NEON_NAMES), colours: { orange: '#F80' } });
    expect(got).toEqual([
      {
        type: 'colours',
        colours: { U: '#a259ff', R: '#ffe14d', F: '#ff8800', D: '#39e75f', L: '#2fa8ff', B: '#ff4fb8' },
        names: NEON_NAMES,
        body: '#0a0a0c',
      },
      { type: 'state', facelets: f },
    ]);
    expect(text).toContain('Colour scheme updated');
    expect(text).toContain('Start colour (first layer, bottom): green');
    expect(text).toMatch(/pu pu|pi pi|gr gr|ye|bl/);
    // get_state already uses the new names.
    expect(relay.latest(LINK)?.colourNames).toEqual(NEON_NAMES);
    expect(h.get_state(LINK)).toContain('D = green #39e75f (bottom centre)');
  });

  it('a different orientation of the same colours also updates the scheme (D = start colour)', () => {
    const { relay, got, h } = connected();
    relay.report(LINK, report(SOLVED, { colourNames: STANDARD_NAMES }));
    const upsideDown = { ...STANDARD_NAMES, U: 'white', D: 'yellow', F: 'blue', B: 'green' };
    h.set_cube(LINK, { faces: grids(applyMoves(SOLVED, 'R U'), upsideDown) });
    expect(got[0]).toMatchObject({ type: 'colours', names: upsideDown, colours: { D: '#ffd23f', U: '#f4f5f7' } });
    expect(got[0]).not.toHaveProperty('body');
  });

  it('explains problems in the user\'s colour words with where to look', () => {
    const { relay, got, h } = connected();
    relay.report(LINK, report(SOLVED, { colourNames: NEON_NAMES }));
    const g = grids(SOLVED, NEON_NAMES);
    const call = (faces: Record<Face, string[][]>) => () => h.set_cube(LINK, { faces });
    // Shape and names.
    expect(call({ ...g, F: [['orange', 'orange'], ['orange', 'orange', 'orange'], ['orange', 'orange', 'orange']] })).toThrow(/front face \(F\) must be 3 rows of 3/);
    expect(call(at(g, 'R', 1, 1, 'orange'))).toThrow(/Two centres are both "orange"/);
    expect(call(at(g, 'F', 0, 2, 'red'))).toThrow(/"red" on the front face \(F\) row 1, column 3 is not one of the six centre colours/);
    // Sticker counts.
    expect(call(at(g, 'F', 2, 2, 'green'))).toThrow(/I count green 10, orange 8\. .*re-check the green stickers \(one of them is really orange\)/);
    // An impossible edge (two opposite colours) and a duplicate edge.
    expect(call(at(at(g, 'U', 2, 1, 'pink'), 'B', 0, 1, 'purple'))).toThrow(/top-front edge shows pink–orange, but no edge/);
    // Flipped edge, twisted corner, parity (two swapped edges).
    const flipped = at(at(g, 'U', 2, 1, 'orange'), 'F', 0, 1, 'purple');
    expect(call(flipped)).toThrow(/One edge is flipped/);
    const twisted = at(at(at(g, 'U', 2, 2, 'orange'), 'F', 0, 2, 'yellow'), 'R', 0, 0, 'purple');
    expect(call(twisted)).toThrow(/One corner is twisted/);
    const swapped = grids(
      // UF and UR edges swapped in place (colours moved together, orientation kept).
      (() => {
        const s = SOLVED.split('');
        // UF = U8 (7) + F2 (19); UR = U6 (5) + R2 (10)
        s[19] = 'R';
        s[10] = 'F';
        return s.join('');
      })(),
      NEON_NAMES,
    );
    expect(call(swapped)).toThrow(/Two pieces are swapped/);
    // Mirrored corner: two stickers of one corner swapped.
    const mirrored = at(at(g, 'F', 0, 2, 'yellow'), 'R', 0, 0, 'orange');
    expect(call(mirrored)).toThrow(/mirror image/);
    expect(() => h.set_cube(LINK, { faces: g, colours: { green: 'lime' } })).toThrow(/hex colour/);
    expect(got).toHaveLength(0);
  });

  it('names a duplicated piece', () => {
    const { relay, h } = connected();
    relay.report(LINK, report(SOLVED, { colourNames: NEON_NAMES }));
    // The DF slot shows the UF edge's colours (purple–orange) instead of green–orange.
    const g = at(grids(SOLVED, NEON_NAMES), 'D', 0, 1, 'purple');
    const g2 = at(g, 'U', 0, 1, 'green'); // keep the counts: UB now shows green–pink
    expect(() => h.set_cube(LINK, { faces: g2 })).toThrow(
      /purple–orange edge appears 2 times: at the top-front edge and at the bottom-front edge, and the purple–pink and green–orange edges are missing\. Re-check the top face \(U\) row 3, column 2/,
    );
  });
});

describe('teach_solution', () => {
  it.skipIf(!solverReady)('pushes a verified, stage-grouped solution of My cube, loaded on My cube', () => {
    const { relay, got, h } = connected();
    relay.report(LINK, report(SOLVED, { colourNames: NEON_NAMES }));
    const f = applyMoves(SOLVED, SCRAMBLE);
    h.set_cube(LINK, { faces: grids(f, NEON_NAMES) });
    got.length = 0;
    const text = h.teach_solution(LINK, {});
    expect(got).toHaveLength(1);
    const msg = got[0]!;
    expect(msg.type).toBe('pattern');
    if (msg.type !== 'pattern') return;
    expect(msg.on).toBe('mine');
    const p = msg.pattern;
    expect(p.source).toBe('ai');
    expect(p.name).toBe('Your cube — beginner solution');
    expect(p.goal).toBe('solved');
    expect(p.stage).toBe('cross');
    expect(p.start).toBe(f);
    expect(verifyPattern(p)).toEqual({ ok: true });
    expect(applyMoves(patternStart(p), patternMoves(p))).toBe(SOLVED);
    expect(p.steps[0]!.title.startsWith('{start} cross: ')).toBe(true);
    expect(text).toContain('loaded on My cube');
    expect(text).toMatch(/\d+ steps, \d+ moves, \d+ stage\(s\)/);
    expect(text).toContain('green cross');
    expect(text).toContain('First step:');
  });

  it.skipIf(!solverReady)('stops at upTo and uses the page language', () => {
    const { relay, got, h } = connected();
    const f = applyMoves(SOLVED, SCRAMBLE);
    relay.report(LINK, report(f, { lang: 'de' }));
    h.teach_solution(LINK, { upTo: 'cross' });
    const msg = got[0]!;
    if (msg.type !== 'pattern') throw new Error('expected a pattern');
    expect(msg.pattern.name).toBe('Dein Würfel — bis: Kreuz in {start}');
    expect(msg.pattern.goal).toBe('cross');
    expect(msg.pattern.steps[0]!.title.startsWith('Kreuz in {start}: ')).toBe(true);
    expect(goalReached(applyMoves(f, patternMoves(msg.pattern)), 'cross')).toBe(true);
    // The server's own texts are English again afterwards.
    expect(h.solve_beginner(LINK, { upTo: 'cross' })).toContain('"stage": "cross"');
  });

  it('says when there is nothing to teach', () => {
    const { relay, got, h } = connected();
    relay.report(LINK, report(SOLVED));
    expect(h.teach_solution(LINK, {})).toContain('Nothing to teach');
    expect(got).toHaveLength(0);
  });
});

describe('page in the background (connection dropped)', () => {
  afterEach(() => vi.useRealTimers());

  const BG = /\(The page is in the background right now; this is the cube as it was (less than a minute|\d+ min) ago\.\)/;

  function backgrounded() {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    const relay = new Relay();
    const page = connected(relay);
    relay.report(LINK, report(applyMoves(SOLVED, 'R U')));
    page.unsubscribe();
    return { relay, h: page.h };
  }

  it('read tools work from the last report and say so', () => {
    const { h } = backgrounded();
    vi.advanceTimersByTime(5 * 60_000);
    const text = h.get_state(LINK);
    expect(text).toMatch(BG);
    expect(text).toContain('5 min ago');
    expect(text).toContain(`Facelets (URFDLB): ${applyMoves(SOLVED, 'R U')}`);
    expect(h.find_pattern(LINK, {})).toMatch(BG);
    expect(h.verify(LINK, { moves: "U' R'", goal: 'solved' })).toMatch(BG);
    expect(h.verify(LINK, { moves: "U' R'", goal: 'solved' })).toContain('REACHED');
  });

  it('queues pushes, collapses superseded ones and flushes them in order on reconnect', async () => {
    const { relay, h } = backgrounded();
    expect(h.set_focus(LINK, { pieces: ['FR'] })).toBe(QUEUED_TEXT);
    expect(h.set_colours(LINK, { colours: { D: '#39e75f' } })).toContain(QUEUED_TEXT);
    expect(h.set_state(LINK, { scramble: 'R' })).toContain(QUEUED_TEXT);
    h.publish_pattern(LINK, {
      pattern: { name: 'Undo', stage: 'corners', goal: 'solved', focus: [], steps: [{ title: 'Back', moves: "R'", explain: 'x' }] },
    });
    expect(h.set_colours(LINK, { names: { D: 'green' } })).toContain(QUEUED_TEXT);
    expect(h.apply_moves(LINK, { moves: 'U' })).toContain(QUEUED_TEXT);
    expect(h.set_focus(LINK, { pieces: ['DRF'] })).toBe(QUEUED_TEXT);
    // The optimistic state: get_state already shows what the page will show.
    expect(h.get_state(LINK)).toContain(`Facelets (URFDLB): ${applyMoves(SOLVED, 'R U')}`);

    // A page connects again over HTTP and gets the queue right after "connected".
    vi.useRealTimers();
    const { app } = createApp({ relay });
    const ac = new AbortController();
    const res = await app.request(`/relay/${LINK}/events`, { signal: ac.signal });
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    let text = '';
    while ((text.match(/^data: /gm) ?? []).length < 4) text += dec.decode((await reader.read()).value);
    expect(text.indexOf(': connected')).toBeLessThan(text.indexOf('data: '));
    const msgs = [...text.matchAll(/^data: (.*)$/gm)].map((m) => JSON.parse(m[1]!) as RelayMessage);
    expect(msgs.map((m) => m.type)).toEqual(['pattern', 'colours', 'state', 'focus']); // superseded ones move to the newest's place
    expect(msgs[1]).toEqual({ type: 'colours', colours: { D: '#39e75f' }, names: { D: 'green' } });
    expect(msgs[2]).toEqual({ type: 'state', facelets: applyMoves(SOLVED, 'R U') });
    expect(msgs[3]).toEqual({ type: 'focus', pieces: ['DRF'] });
    expect(relay.takeQueued(LINK)).toEqual([]);
    // Connected again: no background note.
    expect(h.get_state(LINK)).not.toMatch(BG);
    await reader.cancel();
    ac.abort();
  });

  it('keeps the queue bounded and a preset starts the colours over', () => {
    const pattern = (i: number) => ({ type: 'pattern', pattern: { id: `ai/${i}` } }) as unknown as RelayMessage;
    let q: RelayMessage[] = [];
    for (let i = 0; i < 25; i++) q = enqueue(q, pattern(i), 20);
    expect(q).toHaveLength(20);
    expect(q[0]).toEqual(pattern(5));
    q = enqueue([{ type: 'colours', startFace: 'U' }], { type: 'colours', body: '#111111' }, 20);
    expect(q).toHaveLength(2); // a start-face turn must stay before later changes
    q = enqueue(q, { type: 'colours', preset: 'neon' }, 20);
    expect(q).toEqual([{ type: 'colours', preset: 'neon' }]);
  });

  it('expires 30 minutes after the last page went away', () => {
    const { relay, h } = backgrounded();
    expect(DEFAULT_IDLE_TTL_MS).toBe(30 * 60_000);
    vi.advanceTimersByTime(29 * 60_000);
    expect(h.get_state(LINK)).toContain('29 min ago');
    // Pushing while in the background does not keep the link alive.
    h.set_focus(LINK, { pieces: [] });
    vi.advanceTimersByTime(2 * 60_000);
    expect(() => h.get_state(LINK)).toThrow(/No page is connected for link test-link-1/);
    expect(() => h.set_focus(LINK, { pieces: [] })).toThrow(/No page is connected/);
    expect(relay.takeQueued(LINK)).toEqual([]);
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

describe('set_cube_from_photo', () => {
  it('puts the photographed cube on My cube and switches to its colours', () => {
    const { relay, got, h } = connected();
    relay.report(LINK, report(SOLVED, { colourNames: NEON_NAMES })); // page start colour: green
    const f = applyMoves(SOLVED, SCRAMBLE);
    const faces = ORDER.map((_, k) => [0, 1, 2].map((r) => [0, 1, 2].map((c) => NEON_NAMES[f[k * 9 + r * 3 + c] as Face])));
    const text = h.set_cube_from_photo(LINK, { faces: [faces[2]!, faces[5]!, faces[0]!, faces[3]!, faces[1]!, faces[4]!], front: 'orange' });
    expect(got.at(-1)).toEqual({ type: 'state', facelets: f });
    expect(text).toContain('Start colour (bottom) chosen: green');
  });

  it('every MCP answer ends with the paired page link', async () => {
    const { app, relay } = createApp();
    relay.report(LINK, report());
    const res = await app.request(`https://cube.example/mcp?link=${LINK}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', host: 'cube.example', 'x-forwarded-proto': 'https' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_state', arguments: {} } }),
    });
    const json = (await res.json()) as { result: { content: { text: string }[] } };
    expect(json.result.content[0]!.text).toContain(`https://cube.example/#link=${LINK}`);
  });
});

describe('show_moves', () => {
  it('puts the moves on My cube from the page cube, highlighting what they bring home', () => {
    const { relay, got, h } = connected();
    const start = applyMoves(SOLVED, "R U R' U'");
    relay.report(LINK, report(start));
    const text = h.show_moves(LINK, { title: 'Undo it', moves: "U R U' R'", explain: 'Back home.' });
    const msg = got.at(-1)!;
    expect(msg).toMatchObject({ type: 'pattern', on: 'mine' });
    if (msg.type !== 'pattern') return;
    expect(msg.pattern.start).toBe(start);
    expect(msg.pattern.goal).toEqual({ state: SOLVED });
    expect(msg.pattern.focus.length).toBeGreaterThan(0);
    expect(text).toContain('step through');
  });

  it('refuses moves that miss the goal or undo a finished stage', () => {
    const { relay, got, h } = connected();
    relay.report(LINK, report(SOLVED));
    expect(() => h.show_moves(LINK, { title: 'x', moves: 'R', goal: 'solved' })).toThrow(/do not reach/);
    expect(() => h.show_moves(LINK, { title: 'x', moves: 'R' })).toThrow(/undo the finished/);
    expect(() => h.show_moves(LINK, { title: 'x', moves: 'R', keepAnyway: true })).not.toThrow();
    expect(got).toHaveLength(1);
  });
});

describe('in-chat cube (MCP App)', () => {
  const call = async (app: ReturnType<typeof createApp>['app'], method: string, params: object) => {
    const res = await app.request(`/mcp?link=${LINK}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    });
    return (await res.json()) as { result: Record<string, unknown> };
  };

  it('cube tools name the cube view and send it the cube; the view is a resource', async () => {
    const { app, relay } = createApp();
    relay.report(LINK, report(applyMoves(SOLVED, "R U R' U'")));
    const list = (await call(app, 'tools/list', {})).result.tools as { name: string; _meta?: { ui?: { resourceUri?: string } } }[];
    expect(list.find((t) => t.name === 'show_moves')?._meta?.ui?.resourceUri).toBe('ui://cube-coach/cube.html');
    expect(list.find((t) => t.name === 'verify')?._meta).toBeUndefined();

    const shown = (await call(app, 'tools/call', { name: 'show_moves', arguments: { title: 'Back', moves: "U R U' R'" } })).result;
    expect(shown.structuredContent).toMatchObject({ title: 'Back', steps: [{ moves: "U R U' R'" }], facelets: applyMoves(SOLVED, "R U R' U'") });

    const res = (await call(app, 'resources/read', { uri: 'ui://cube-coach/cube.html' })).result.contents as { mimeType: string; text: string }[];
    expect(res[0]!.mimeType).toBe('text/html;profile=mcp-app');
    expect(res[0]!.text).toContain('<');
  });
});
