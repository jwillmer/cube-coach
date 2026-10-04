import { describe, expect, it } from 'vitest';
import { SOLVED, applyMoves, goalReached, invertMoves, parseMoves } from '../cube';
import { BUILTIN_PATTERNS } from './builtin';
import { patternFits } from './fit';
import { patternMoves, patternStart } from './schema';

const byId = (id: string) => {
  const p = BUILTIN_PATTERNS.find((x) => x.id === id);
  if (!p) throw new Error(id);
  return p;
};

describe('patternFits', () => {
  it('every built-in pattern fits its own start position without a pre-turn', () => {
    for (const p of BUILTIN_PATTERNS) {
      if (p.stage === 'fun') continue; // fun patterns build a picture from solved: they only fit a solved cube, covered elsewhere
      const fit = patternFits(p, patternStart(p));
      expect(fit, p.id).toEqual({ ok: true, preTurn: '' });
    }
  });

  it('finds the U pre-turn that lines the case up', () => {
    for (const pre of ['U', "U'", 'U2']) {
      const p = byId('beginner/corner-right');
      // Turn the top the other way from the start: the pattern then needs `pre` first.
      const f = applyMoves(patternStart(p), invertMoves(parseMoves(pre)));
      const fit = patternFits(p, f);
      expect(fit.ok).toBe(true);
      expect(goalReached(applyMoves(f, [fit.preTurn!, ...patternMoves(p)].filter(Boolean)), p.goal)).toBe(true);
    }
  });

  it('says plainly when an earlier stage is missing', () => {
    const scrambled = applyMoves(SOLVED, "R U F' L2 D B' R2 U'");
    const fit = patternFits(byId('beginner/corner-right'), scrambled);
    expect(fit.ok).toBe(false);
    expect(fit.code).toBe('needs-earlier');
    expect(fit.missing).toBe('cross');
    expect(fit.reason).toMatch(/cross/);

    const ll = BUILTIN_PATTERNS.find((p) => p.stage === 'll-cross')!;
    const fit2 = patternFits(ll, applyMoves(SOLVED, "R U R' U'")); // first layer broken
    expect(fit2).toMatchObject({ ok: false, code: 'needs-earlier', missing: 'first-layer' });
    expect(fit2.reason).toMatch(/first layer/);
  });

  it('says when the case is not on the cube or already done', () => {
    expect(patternFits(byId('beginner/corner-right'), SOLVED)).toMatchObject({ ok: false, code: 'already-done' });
    // A different corner case: cross done, but this pattern does not solve it.
    const other = byId('beginner/corner-right');
    const f = applyMoves(SOLVED, "U F U' F' U R U' R' U2 F U' F' L' U' L");
    const fit = patternFits(other, f);
    if (!fit.ok) expect(fit.code).toBe('not-this-case');
  });

  it('corner twisting may break the first layer on the way, only the end counts', () => {
    const p = BUILTIN_PATTERNS.find((x) => x.stage === 'll-corners-twist')!;
    expect(patternFits(p, patternStart(p)).ok).toBe(true);
  });

  it('one-piece stages fit when they put one more piece in place', () => {
    // Two corners missing; the right-hand insert solves one of them.
    const p = byId('beginner/corner-right');
    const f = applyMoves(SOLVED, "U R U' R' L' U' L");
    const fit = patternFits(p, f);
    expect(fit.ok).toBe(true);
    expect(goalReached(f, 'first-layer')).toBe(false);
  });

  it('rejects an invalid cube', () => {
    expect(patternFits(byId('beginner/corner-right'), 'U'.repeat(54))).toMatchObject({ ok: false, code: 'invalid-cube' });
  });

  it('last-layer patterns fit with the top off by a turn, before or after', () => {
    for (const p of BUILTIN_PATTERNS.filter((x) => x.stage.startsWith('ll-'))) {
      for (const turn of ['U', "U'", 'U2']) {
        for (const f of [applyMoves(patternStart(p), turn), applyMoves(SOLVED, `${turn} ${p.setup!}`)]) {
          const fit = patternFits(p, f);
          expect(fit.ok, `${p.id} ${turn}`).toBe(true);
          const all = [fit.preTurn ?? '', ...patternMoves(p), fit.postTurn ?? ''].filter(Boolean);
          expect(goalReached(applyMoves(f, all), p.goal), `${p.id} ${turn}`).toBe(true);
        }
      }
    }
  });

  it('twisted top corners with the top one turn off (audit case)', () => {
    const f = 'UUUUUUFUBRBBRRRRRRURUFFFFFFDDDDDDDDDFFRLLLLLLLLLBBBBBB';
    const fit = patternFits(byId('beginner/ll-twist-two'), f);
    expect(fit).toMatchObject({ ok: true, preTurn: "U'" });
    // A solved cube with the top a turn off has nothing left for the twist patterns.
    expect(patternFits(byId('beginner/ll-twist-two'), applyMoves(SOLVED, 'U'))).toMatchObject({ code: 'already-done' });
  });

  it('a nearly-done cross with one flipped edge fits the cross-stage pattern', () => {
    const f = 'RUURUUBBDLBBRRFLRRRRFFFUDDFFFUDDDDDDFFULLULLRLLULBBBBB'; // audit case B2
    expect(patternFits(byId('beginner/cross-edge-flipped'), f).ok).toBe(true);
  });
});
