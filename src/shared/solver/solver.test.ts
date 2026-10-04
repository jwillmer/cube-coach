import { describe, expect, it } from 'vitest';
import { type GoalName, SOLVED, applyMoves, goalReached, parseMoves } from '../cube';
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
