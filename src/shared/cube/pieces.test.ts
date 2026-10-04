import { describe, expect, it } from 'vitest';
import {
  SOLVED,
  applyMoves,
  goalReached,
  invertMoves,
  locatePiece,
  parseMoves,
  pieceAtFacelet,
  pieceStickers,
  validate,
  type Goal,
  type PieceId,
} from './index';

const inverse = (alg: string) => invertMoves(parseMoves(alg));

function swap(f: string, a: number, b: number): string {
  const c = f.split('');
  [c[a], c[b]] = [c[b]!, c[a]!];
  return c.join('');
}

describe('pieces', () => {
  it('pieceStickers / pieceAtFacelet', () => {
    expect(pieceStickers('UFR')).toEqual([8, 20, 9]);
    expect(pieceStickers('UF')).toEqual([7, 19]);
    expect(pieceStickers('DBR')).toEqual([35, 51, 17]);
    expect(pieceAtFacelet(4)).toBe('center');
    expect(pieceAtFacelet(8)).toBe('UFR');
    expect(pieceAtFacelet(19)).toBe('UF');
    let count = 0;
    for (let i = 0; i < 54; i++) if (pieceAtFacelet(i) !== 'center') count++;
    expect(count).toBe(48);
    expect(() => pieceAtFacelet(54)).toThrow();
  });

  it('locatePiece', () => {
    expect(locatePiece(SOLVED, 'UF')).toEqual({ position: 'UF', oriented: true });
    expect(locatePiece(applyMoves(SOLVED, 'U'), 'UF')).toEqual({ position: 'UL', oriented: true });
    expect(locatePiece(applyMoves(SOLVED, 'F'), 'UF')).toEqual({ position: 'FR', oriented: false });
    expect(locatePiece(applyMoves(SOLVED, 'R'), 'UFR')).toEqual({ position: 'URB', oriented: false });
    expect(locatePiece(applyMoves(SOLVED, 'R2'), 'UFR')).toEqual({ position: 'DBR', oriented: true });
  });
});

describe('validate', () => {
  it('accepts reachable cubes', () => {
    expect(validate(SOLVED)).toEqual({ ok: true });
    expect(validate(applyMoves(SOLVED, "R U2 F' L D B2 M"))).toEqual({ ok: false, code: 'centers', message: expect.any(String) });
    expect(validate(applyMoves(SOLVED, "R U2 F' L D B2 R' U'"))).toEqual({ ok: true });
  });

  it('catches a twisted corner', () => {
    const [a, b, c] = pieceStickers('UFR') as [number, number, number];
    const s = SOLVED.split('');
    [s[a], s[b], s[c]] = [SOLVED[c]!, SOLVED[a]!, SOLVED[b]!];
    const r = validate(applyMoves(s.join(''), "R U F'"));
    expect(r.ok === false && r.code).toBe('corner-twist');
  });

  it('catches a flipped edge', () => {
    const [a, b] = pieceStickers('UF') as [number, number];
    const r = validate(applyMoves(swap(SOLVED, a, b), "L D2 B"));
    expect(r.ok === false && r.code).toBe('edge-flip');
  });

  it('catches a swapped pair', () => {
    const [a1, a2] = pieceStickers('UF') as [number, number];
    const [b1, b2] = pieceStickers('UR') as [number, number];
    const r = validate(swap(swap(SOLVED, a1, b1), a2, b2));
    expect(r.ok === false && r.code).toBe('parity');
  });

  it('catches a missing piece', () => {
    // UF shows F/F, so some edge is impossible.
    const r = validate(swap(SOLVED, pieceStickers('UF')[0]!, pieceStickers('FR')[0]!));
    expect(r.ok === false && r.code).toBe('missing-piece');
  });

  it('catches wrong colour counts and centres', () => {
    const r1 = validate('U' + SOLVED.slice(1, 53) + 'U');
    expect(r1.ok === false && r1.code).toBe('colour-count');
    const r2 = validate(SOLVED.slice(0, 53));
    expect(r2.ok === false && r2.code).toBe('colour-count');
    const r3 = validate(swap(SOLVED, 4, 13));
    expect(r3.ok === false && r3.code).toBe('centers');
    if (!r3.ok) expect(r3.message.length).toBeGreaterThan(10);
  });
});

describe('goalReached', () => {
  const ALL: Exclude<Goal, { pieces: PieceId[] }>[] = [
    'solved',
    'daisy',
    'cross',
    'first-layer',
    'two-layers',
    'll-cross',
    'll-edges',
    'll-corners-position',
  ];
  const reached = (f: string) => ALL.filter((g) => goalReached(f, g));

  it('solved cube meets every goal except the daisy', () => {
    expect(reached(SOLVED)).toEqual(ALL.filter((g) => g !== 'daisy'));
  });

  it('daisy', () => {
    const daisy = applyMoves(SOLVED, 'F2 R2 B2 L2');
    expect(reached(daisy)).toEqual(['daisy']);
    expect(goalReached(applyMoves(daisy, 'U'), 'daisy')).toBe(true);
    expect(goalReached(applyMoves(daisy, 'F'), 'daisy')).toBe(false);
  });

  it('cross only', () => {
    expect(reached(applyMoves(SOLVED, "R U R' U'"))).toEqual(['cross']);
  });

  it('first layer, middle edge out', () => {
    expect(reached(applyMoves(SOLVED, inverse("U R U' R' U' F' U F")))).toEqual(['cross', 'first-layer']);
  });

  it('two layers, last-layer cross, not edges', () => {
    expect(reached(applyMoves(SOLVED, inverse("R U R' U R U2 R'")))).toEqual([
      'cross',
      'first-layer',
      'two-layers',
      'll-cross',
    ]);
    expect(reached(applyMoves(SOLVED, inverse("F R U R' U' F'")))).toEqual(['cross', 'first-layer', 'two-layers']);
  });

  it('last-layer edges solved, corners not in place', () => {
    expect(reached(applyMoves(SOLVED, inverse("U R U' L' U R' U' L")))).toEqual([
      'cross',
      'first-layer',
      'two-layers',
      'll-cross',
      'll-edges',
    ]);
  });

  it('corners in place but twisted', () => {
    const f = applyMoves(SOLVED, "(R' D' R D)2 U (R' D' R D)4 U'");
    expect(reached(f)).toEqual(ALL.filter((g) => g !== 'daisy' && g !== 'solved'));
  });

  it('piece goals', () => {
    expect(goalReached(applyMoves(SOLVED, 'U'), { pieces: ['FR', 'DF'] })).toBe(true);
    expect(goalReached(applyMoves(SOLVED, 'R'), { pieces: ['FR'] })).toBe(false);
  });

  it('centres must be in place', () => {
    expect(reached(applyMoves(SOLVED, 'x'))).toEqual([]);
    expect(goalReached(applyMoves(SOLVED, 'M'), { pieces: ['UFR'] })).toBe(false);
    // M2 E2 S2 puts every centre back, so only the pieces count there.
    expect(goalReached(applyMoves(SOLVED, 'M2 E2 S2'), { pieces: ['UFR'] })).toBe(true);
  });
});
