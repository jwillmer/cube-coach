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
  fun: 'solved',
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
    for (const p of BUILTIN_PATTERNS) {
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

  it('pretty patterns look right', () => {
    const superflip = applyMoves(SOLVED, BUILTIN_PATTERNS.find((p) => p.id === 'fun/superflip')!.setup!);
    for (const e of ['UF', 'UR', 'UB', 'UL', 'DF', 'DR', 'DB', 'DL', 'FR', 'FL', 'BR', 'BL'] as const) {
      expect(locatePiece(superflip, e)).toEqual({ position: e, oriented: false });
    }
    for (const c of ['UFR', 'URB', 'UBL', 'ULF', 'DRF', 'DFL', 'DLB', 'DBR'] as const) expect(pieceSolved(superflip, c)).toBe(true);
    const checker = applyMoves(SOLVED, 'M2 E2 S2');
    expect(checker.slice(0, 9)).toBe('UDUDUDUDU');
  });
});
