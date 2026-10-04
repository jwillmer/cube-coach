import { describe, expect, it } from 'vitest';
import { SOLVED, applyMoves, goalReached, locatePiece, parseMoves, pieceSolved } from '../cube';
import { STAGES, patternStart, verifyPattern } from './schema';
import { BUILTIN_PATTERNS } from './builtin';

const STAGE_GOAL: Record<string, string> = {
  cross: 'cross',
  corners: 'first-layer',
  middle: 'two-layers',
  'll-cross': 'll-cross',
  'll-edges': 'll-edges',
  'll-corners-position': 'll-corners-position',
  'll-corners-twist': 'solved',
  next: 'cross',
};

describe('BUILTIN_PATTERNS', () => {
  it('ids are unique and every stage has patterns', () => {
    const ids = BUILTIN_PATTERNS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of STAGES) expect(BUILTIN_PATTERNS.some((p) => p.stage === s), s).toBe(true);
  });

  it.each(BUILTIN_PATTERNS.map((p) => [p.id, p] as const))('%s is verified', (_id, p) => {
    expect(verifyPattern(p)).toEqual({ ok: true });
    expect(p.source).toBe('builtin');
    // the start is a real case: the goal is not reached before the steps
    expect(goalReached(patternStart(p), p.goal)).toBe(false);
  });

  it('goals are the stage goals (daisy cases may stop at the daisy)', () => {
    for (const p of BUILTIN_PATTERNS.filter((x) => x.stage !== 'fun')) {
      const ok = p.goal === STAGE_GOAL[p.stage] || (p.stage === 'cross' && p.goal === 'daisy');
      expect(ok, p.id).toBe(true);
    }
  });

  it('beginner patterns use face turns only', () => {
    for (const p of BUILTIN_PATTERNS.filter((x) => x.stage !== 'fun')) {
      for (const s of p.steps) for (const m of parseMoves(s.moves)) expect(m, p.id).toMatch(/^[UDLRFB](2|')?$/);
    }
  });

  it('earlier stages are solved at the start of each beginner case', () => {
    const before: Record<string, string> = {
      corners: 'cross',
      middle: 'first-layer',
      'll-cross': 'two-layers',
      'll-edges': 'll-cross',
      'll-corners-position': 'll-edges',
      'll-corners-twist': 'll-corners-position',
    };
    for (const p of BUILTIN_PATTERNS) {
      const prev = before[p.stage];
      if (prev) expect(goalReached(patternStart(p), prev as never), p.id).toBe(true);
    }
  });

  it('pretty patterns start solved and end exactly in their picture', () => {
    const fun = BUILTIN_PATTERNS.filter((p) => p.stage === 'fun');
    expect(fun.map((p) => p.id).sort()).toEqual(
      ['fun/checkerboard', 'fun/cube-in-cube', 'fun/six-spots', 'fun/superflip'],
    );
    const end = (id: string) => {
      const p = fun.find((x) => x.id === id)!;
      expect(patternStart(p), id).toBe(SOLVED);
      const f = applyMoves(SOLVED, p.steps.map((s) => s.moves).join(' '));
      expect(p.goal, id).toEqual({ state: f });
      expect(goalReached(f, p.goal)).toBe(true);
      // every step but the last stops short of the picture
      let g = SOLVED;
      for (const s of p.steps.slice(0, -1)) {
        g = applyMoves(g, s.moves);
        expect(goalReached(g, p.goal), `${id}: ${s.title}`).toBe(false);
      }
      return f;
    };
    const faces = (f: string) => [0, 1, 2, 3, 4, 5].map((i) => f.slice(i * 9, i * 9 + 9));

    // checkerboard: each side alternates its own colour with the opposite side's colour
    const opp: Record<string, string> = { U: 'D', D: 'U', R: 'L', L: 'R', F: 'B', B: 'F' };
    for (const face of faces(end('fun/checkerboard'))) {
      const [a, b] = [face[0]!, face[1]!];
      expect(b).toBe(opp[a]);
      expect(face).toBe(`${a}${b}`.repeat(4) + a);
    }

    // six spots: each side is one colour with a differently coloured centre
    for (const face of faces(end('fun/six-spots'))) {
      const rim = face.slice(0, 4) + face.slice(5);
      expect(rim).toBe(rim[0]!.repeat(8));
      expect(face[4]).not.toBe(rim[0]);
    }

    // superflip: every edge home but flipped, every corner solved
    const superflip = end('fun/superflip');
    for (const e of ['UF', 'UR', 'UB', 'UL', 'DF', 'DR', 'DB', 'DL', 'FR', 'FL', 'BR', 'BL'] as const) {
      expect(locatePiece(superflip, e)).toEqual({ position: e, oriented: false });
    }
    for (const c of ['UFR', 'URB', 'UBL', 'ULF', 'DRF', 'DFL', 'DLB', 'DBR'] as const) expect(pieceSolved(superflip, c)).toBe(true);

    // cube in a cube: a real, unsolved position
    expect(end('fun/cube-in-cube')).not.toBe(SOLVED);
  });

  it('an exact-picture goal is only reached by that picture', () => {
    const checker = applyMoves(SOLVED, 'M2 E2 S2');
    expect(goalReached(checker, { state: checker })).toBe(true);
    expect(goalReached(SOLVED, { state: checker })).toBe(false);
    expect(goalReached(applyMoves(checker, 'U'), { state: checker })).toBe(false);
  });

  it('beginner cases for a nearly-done cross and a middle edge in the wrong spot', () => {
    const byId = (id: string) => BUILTIN_PATTERNS.find((p) => p.id === id)!;
    const flipped = byId('beginner/cross-edge-flipped');
    expect(flipped.stage).toBe('cross');
    const f = patternStart(flipped);
    expect(locatePiece(f, 'DF')).toEqual({ position: 'DF', oriented: false });
    for (const e of ['DR', 'DB', 'DL'] as const) expect(pieceSolved(f, e)).toBe(true);

    const wrong = byId('beginner/middle-wrong-slot');
    expect(wrong.stage).toBe('middle');
    const m = patternStart(wrong);
    expect(locatePiece(m, 'FR').position).toBe('FL');
    expect(BUILTIN_PATTERNS.some((p) => p.id === 'beginner/middle-stuck')).toBe(true);
    const stuck = patternStart(byId('beginner/middle-stuck'));
    expect(locatePiece(stuck, 'FR')).toEqual({ position: 'FR', oriented: false });
  });

  it('repeated triggers are one step each', () => {
    for (const p of BUILTIN_PATTERNS.filter((x) => x.stage === 'corners' || x.stage === 'll-corners-twist')) {
      for (const s of p.steps) expect(parseMoves(s.moves).length, `${p.id}: ${s.title}`).toBeLessThanOrEqual(4);
    }
    const front = BUILTIN_PATTERNS.find((p) => p.id === 'beginner/corner-front')!;
    expect(front.steps.map((s) => s.title)).toEqual([1, 2, 3, 4, 5].map((n) => `Trigger ${n} of 5`));
  });
});
