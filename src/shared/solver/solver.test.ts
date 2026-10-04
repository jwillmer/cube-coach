import { describe, expect, it } from 'vitest';
import { type GoalName, SOLVED, applyMoves, goalReached, parseMoves, pieceSolved } from '../cube';
import { solveBeginner } from '.';
import { randomMoves, seededRandom } from './scrambles.test-helper';

const STAGE_GOAL: Record<string, GoalName> = {
  cross: 'cross',
  corners: 'first-layer',
  middle: 'two-layers',
  'll-cross': 'll-cross',
  'll-edges': 'll-edges',
  'll-corners-position': 'll-corners-position',
  'll-corners-twist': 'solved',
};
const ALLOWED = /^[UDLRFB](2|')?$/;

describe('solveBeginner', () => {
  it('solved cube needs nothing', () => {
    expect(solveBeginner(SOLVED)).toEqual([]);
  });

  it('300 seeded scrambles: every stage reaches its goal, the whole solve reaches solved', () => {
    const rand = seededRandom(42);
    let total = 0;
    for (let i = 0; i < 300; i++) {
      const scramble = randomMoves(rand);
      let f = applyMoves(SOLVED, scramble);
      const stages = solveBeginner(f);
      for (const s of stages) {
        expect(s.steps.length).toBeGreaterThan(0);
        for (const step of s.steps) {
          const moves = parseMoves(step.moves);
          expect(moves.length).toBeGreaterThan(0);
          for (const m of moves) expect(m).toMatch(ALLOWED);
          total += moves.length;
          f = applyMoves(f, moves);
        }
        expect(goalReached(f, STAGE_GOAL[s.stage]!), `${scramble} / ${s.stage}`).toBe(true);
      }
      expect(goalReached(f, 'solved'), scramble).toBe(true);
    }
    console.info(`average beginner solve: ${(total / 300).toFixed(1)} moves`);
    expect(total / 300).toBeLessThan(220);
  });
});

describe('solveBeginner options', () => {
  const rand = seededRandom(7);
  const scrambles = Array.from({ length: 60 }, () => randomMoves(rand));

  it('direct cross reaches the cross and the whole solve still works', () => {
    for (const s of scrambles) {
      let f = applyMoves(SOLVED, s);
      const stages = solveBeginner(f, { cross: 'direct' });
      expect(stages[0]!.stage).toBe('cross');
      const crossMoves = stages[0]!.steps.flatMap((st) => parseMoves(st.moves));
      expect(goalReached(applyMoves(f, crossMoves), 'cross')).toBe(true);
      for (const st of stages.flatMap((x) => x.steps)) f = applyMoves(f, st.moves);
      expect(goalReached(f, 'solved')).toBe(true);
    }
  });

  it('upTo stops at the goal', () => {
    for (const upTo of ['daisy', 'cross', 'first-layer', 'two-layers', 'll-cross', 'll-edges', 'll-corners-position'] as const) {
      for (const s of scrambles.slice(0, 15)) {
        let f = applyMoves(SOLVED, s);
        const stages = solveBeginner(f, { upTo });
        const steps = stages.flatMap((x) => x.steps);
        for (const st of steps) f = applyMoves(f, st.moves);
        expect(goalReached(f, upTo), `${upTo} ${s}`).toBe(true);
      }
    }
  });

  it('pieces goal and already-reached goal', () => {
    const f = applyMoves(SOLVED, scrambles[0]!);
    const stages = solveBeginner(f, { upTo: { pieces: ['DF', 'DR'] } });
    let g = f;
    for (const st of stages.flatMap((x) => x.steps)) g = applyMoves(g, st.moves);
    expect(goalReached(g, { pieces: ['DF', 'DR'] })).toBe(true);
    expect(solveBeginner(applyMoves(SOLVED, "U R U' R'"), { upTo: 'cross' })).toEqual([]);
  });

  it('only the last-layer stages for a last-layer case, and texts are filled in', () => {
    const stages = solveBeginner(applyMoves(SOLVED, "F R U R' U' F'"));
    expect(stages[0]!.stage).toBe('ll-cross');
    for (const st of stages.flatMap((x) => x.steps)) {
      expect(st.title.length).toBeGreaterThan(0);
      expect(st.explain).not.toMatch(/\{(?!start\}|last\})\w+\}/);
    }
  });

  it('rejects an impossible cube', () => {
    expect(() => solveBeginner('U'.repeat(54))).toThrow();
  });
});

describe('nearly-done cross', () => {
  const rand = seededRandom(99);
  // Cubes with the cross solved and the rest scrambled.
  const crossDone = Array.from({ length: 25 }, () => {
    const f = applyMoves(SOLVED, randomMoves(rand));
    const moves = solveBeginner(f, { upTo: 'cross' }).flatMap((s) => s.steps.map((st) => st.moves));
    return applyMoves(f, moves.join(' '));
  });
  const CROSS = ['DF', 'DR', 'DB', 'DL'] as const;
  const BREAKS: Record<string, string> = {
    'one edge flipped': "F' D R' D'",
    'two edges swapped': "F2 U' R2 U F2",
    'one edge lifted to the top': "R2 U",
    'flipped and the bottom turned': "F' D R' D' D",
    'swapped and the bottom turned': "F2 U' R2 U F2 D'",
  };

  for (const [name, breakMoves] of Object.entries(BREAKS)) {
    it(`${name}: no daisy, few steps, done edges never broken at the end of a step`, () => {
      for (const start of crossDone) {
        const f = applyMoves(start, breakMoves);
        expect(goalReached(f, 'cross')).toBe(false);
        const stages = solveBeginner(f, { upTo: 'cross' });
        expect(stages).toHaveLength(1);
        const steps = stages[0]!.steps;
        expect(steps.length, `${name}: ${steps.map((s) => s.moves).join(' | ')}`).toBeLessThanOrEqual(3);
        expect(steps.some((s) => /daisy|petal/i.test(s.title))).toBe(false);
        const total = steps.reduce((n, s) => n + parseMoves(s.moves).length, 0);
        expect(total).toBeLessThanOrEqual(12);
        let g = f;
        let done: string[] | null = null;
        for (const st of steps) {
          g = applyMoves(g, st.moves);
          const now = CROSS.filter((e) => pieceSolved(g, e));
          if (done) for (const e of done) expect(now, `${name}: ${st.title}`).toContain(e);
          done = now;
        }
        expect(goalReached(g, 'cross')).toBe(true);
      }
    });
  }

  it('explains the flipped and the swapped edge in beginner words', () => {
    const flipped = solveBeginner(applyMoves(SOLVED, "F' D R' D'"), { upTo: 'cross' })[0]!.steps;
    expect(flipped).toHaveLength(1);
    expect(flipped[0]!.explain).toMatch(/right place but flipped/);
    const swapped = solveBeginner(applyMoves(SOLVED, "F2 U' R2 U F2"), { upTo: 'cross' })[0]!.steps;
    expect(swapped[0]!.explain).toMatch(/wrong spot.*Lift it up/);
    expect(swapped[0]!.moves).toMatch(/^[FRBL]2 U\S* [FRBL]2$/);
  });

  it('still builds the daisy when fewer than two cross edges are right', () => {
    const f = applyMoves(SOLVED, "F2 R2 B2 L2 U F' L D2");
    const steps = solveBeginner(f, { upTo: 'cross' })[0]!.steps;
    expect(steps.some((s) => /petal|daisy/i.test(s.title + s.explain))).toBe(true);
  });
});

describe('repeated triggers', () => {
  it('one step per trigger, counted', () => {
    const stages = solveBeginner(applyMoves(SOLVED, "U R U' R' U R U' R' U R U' R' U R U' R' U R U' R'"));
    const steps = stages.find((s) => s.stage === 'corners')!.steps.filter((s) => s.moves === "R U R' U'");
    expect(steps.map((s) => s.title)).toEqual([1, 2, 3, 4, 5].map((n) => `Trigger ${n} of 5`));
    for (const st of solveBeginner(applyMoves(SOLVED, "U D' R' D R D' R' D R U' D' R' D R")).flatMap((s) => s.steps)) {
      expect(parseMoves(st.moves).length).toBeLessThanOrEqual(8);
    }
  });
});
