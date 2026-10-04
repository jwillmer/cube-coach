import { describe, expect, it } from 'vitest';
import { SOLVED, applyMoves, invertMoves, parseMoves, pieceStickers } from '../cube';
import { type Pattern, PatternSchema, patternStart, verifyPattern } from './schema';

const edgeRight: Pattern = {
  id: 'beginner/l2-right',
  source: 'builtin',
  stage: 'middle',
  name: 'Second layer — edge goes right',
  setup: invertMoves(parseMoves("U R U' R' U' F' U F")).join(' '),
  goal: 'two-layers',
  focus: ['FR'],
  steps: [
    { title: 'Move away', moves: "U R U' R'", explain: 'Lift the right slot out.' },
    { title: 'Re-pair', moves: "U' F' U F", explain: 'Bring the edge down.', focus: ['FR'] },
  ],
};

describe('PatternSchema', () => {
  it('accepts a pattern', () => {
    expect(PatternSchema.parse(edgeRight)).toEqual(edgeRight);
    expect(PatternSchema.safeParse({ ...edgeRight, goal: { pieces: ['FR', 'UFR'] } }).success).toBe(true);
  });

  it('rejects bad data', () => {
    const { setup: _s, ...noStart } = edgeRight;
    expect(PatternSchema.safeParse(noStart).success).toBe(false);
    expect(PatternSchema.safeParse({ ...edgeRight, stage: 'f2l' }).success).toBe(false);
    expect(PatternSchema.safeParse({ ...edgeRight, focus: ['XY'] }).success).toBe(false);
    expect(PatternSchema.safeParse({ ...edgeRight, goal: 'f2l' }).success).toBe(false);
    expect(PatternSchema.safeParse({ ...edgeRight, start: 'U'.repeat(54).slice(1) }).success).toBe(false);
  });
});

describe('patternStart / verifyPattern', () => {
  it('start from setup or explicit facelets', () => {
    const start = applyMoves(SOLVED, edgeRight.setup!);
    expect(patternStart(edgeRight)).toBe(start);
    const { setup: _s, ...rest } = edgeRight;
    expect(patternStart({ ...rest, start })).toBe(start);
  });

  it('happy path', () => {
    expect(verifyPattern(edgeRight)).toEqual({ ok: true });
    expect(verifyPattern({ ...edgeRight, goal: 'solved' })).toEqual({ ok: true });
  });

  it('wrong moves do not reach the goal', () => {
    const bad = { ...edgeRight, steps: [{ title: 'Oops', moves: "U R U' R'", explain: '' }] };
    const r = verifyPattern(bad);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/does not reach the goal/);
  });

  it('unreadable step moves', () => {
    const r = verifyPattern({ ...edgeRight, steps: [{ title: 'Bad', moves: 'R Q', explain: '' }] });
    expect(r.ok === false && r.message).toMatch(/Step 1 \("Bad"\)/);
  });

  it('impossible start position', () => {
    const [a, b] = pieceStickers('UF') as [number, number];
    const c = SOLVED.split('');
    [c[a], c[b]] = [c[b]!, c[a]!];
    const { setup: _s, ...rest } = edgeRight;
    const r = verifyPattern({ ...rest, start: c.join(''), goal: 'solved' });
    expect(r.ok === false && r.message).toMatch(/not a real cube/);
  });

  it('bad setup', () => {
    const r = verifyPattern({ ...edgeRight, setup: 'R Q' });
    expect(r.ok === false && r.message).toMatch(/setup/);
  });
});
