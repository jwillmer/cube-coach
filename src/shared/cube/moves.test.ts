import { beforeAll, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { cube3x3x3 } from 'cubing/puzzles';
import type { KPuzzle } from 'cubing/kpuzzle';
import {
  SOLVED,
  STICKERS,
  applyMoves,
  invertMoves,
  moveGeometry,
  parseMoves,
  simplifyMoves,
  validate,
} from './index';
import { kpatternToFacelets } from './kpattern.test-helper';

const BASIC = ['U', 'D', 'L', 'R', 'F', 'B', 'M', 'E', 'S', 'x', 'y', 'z', 'Uw', 'Dw', 'Lw', 'Rw', 'Fw', 'Bw'];
const ALL_TOKENS = BASIC.flatMap((m) => [m, `${m}'`, `${m}2`, `${m}2'`]);

function randomMoves(n: number, pool = ALL_TOKENS): string[] {
  return Array.from({ length: n }, () => pool[Math.floor(Math.random() * pool.length)]!);
}

describe('parseMoves', () => {
  it('normalises tokens', () => {
    expect(parseMoves("R U R' U'")).toEqual(['R', 'U', "R'", "U'"]);
    expect(parseMoves('  (R  U2)  F2\' ')).toEqual(['R', 'U2', "F2'"]);
    expect(parseMoves("r u' M E2 S x y' z2")).toEqual(['Rw', "Uw'", 'M', 'E2', 'S', 'x', "y'", 'z2']);
    expect(parseMoves('Rw Lw2 Fw\'')).toEqual(['Rw', 'Lw2', "Fw'"]);
    expect(parseMoves('(R U)2')).toEqual(['R', 'U', 'R', 'U']);
    expect(parseMoves('')).toEqual([]);
  });

  it('throws readable errors', () => {
    expect(() => parseMoves('R Q')).toThrow(/"Q" is not a move/);
    expect(() => parseMoves('R U (')).toThrow(/Could not read the moves/);
    expect(() => parseMoves('3Rw')).toThrow(/numbered layers/);
    expect(() => parseMoves('R%')).toThrow(Error);
  });
});

describe('invertMoves / simplifyMoves', () => {
  it('inverts', () => {
    expect(invertMoves(['R', 'U', "R'", 'F2', "Rw'"])).toEqual(['Rw', 'F2', 'R', "U'", "R'"]);
  });
  it('simplifies adjacent same-face turns', () => {
    expect(simplifyMoves(['R', 'R'])).toEqual(['R2']);
    expect(simplifyMoves(['R', "R'"])).toEqual([]);
    expect(simplifyMoves(['U', 'R', 'R2', 'R', 'U'])).toEqual(['U2']);
    expect(simplifyMoves(['R2', 'R'])).toEqual(["R'"]);
    expect(simplifyMoves(['R', 'L', 'R'])).toEqual(['R', 'L', 'R']);
  });
});

describe('applyMoves', () => {
  it('every move ×4 is identity, move·inverse is identity', () => {
    for (const m of BASIC) {
      expect(applyMoves(SOLVED, [m, m, m, m]), m).toBe(SOLVED);
      const mixed = applyMoves(SOLVED, "R U F' L2 D B'");
      expect(applyMoves(applyMoves(mixed, [m]), invertMoves([m])), m).toBe(mixed);
      expect(applyMoves(SOLVED, [m]), m).not.toBe(SOLVED);
    }
  });

  it("(R U R' U')×6 is identity", () => {
    expect(applyMoves(SOLVED, "(R U R' U')6")).toBe(SOLVED);
    expect(applyMoves(SOLVED, "(R U R' U')3")).not.toBe(SOLVED);
  });

  it('random sequence · inverse = identity', () => {
    for (let i = 0; i < 20; i++) {
      const seq = randomMoves(30);
      expect(applyMoves(applyMoves(SOLVED, seq), invertMoves(seq))).toBe(SOLVED);
    }
  });

  it('known facts about single moves', () => {
    const r = applyMoves(SOLVED, 'R');
    // U face right column now shows F colour; F right column shows D colour.
    expect([r[2], r[5], r[8]].join('')).toBe('FFF');
    expect([r[20], r[23], r[26]].join('')).toBe('DDD');
    const u = applyMoves(SOLVED, 'U');
    expect(u.slice(18, 21)).toBe('RRR'); // F top row shows R
    const f = applyMoves(SOLVED, 'F');
    expect([f[6], f[7], f[8]].join('')).toBe('LLL'); // U bottom row shows L
  });

  it('checkerboard M2 E2 S2', () => {
    const c = applyMoves(SOLVED, 'M2 E2 S2');
    expect(c.slice(0, 9)).toBe('UDUDUDUDU');
    expect(c.slice(18, 27)).toBe('FBFBFBFBF');
    expect(applyMoves(c, 'M2 E2 S2')).toBe(SOLVED);
  });

  it('superflip flips every edge and nothing else', () => {
    const s = applyMoves(SOLVED, "U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2");
    for (let face = 0; face < 6; face++) {
      const block = s.slice(face * 9, face * 9 + 9);
      const own = SOLVED[face * 9]!;
      for (const i of [0, 2, 4, 6, 8]) expect(block[i]).toBe(own); // corners + centre
      for (const i of [1, 3, 5, 7]) expect(block[i]).not.toBe(own); // edges flipped
    }
    expect(validate(s)).toEqual({ ok: true });
  });
});

describe('moveGeometry', () => {
  it('describes moves', () => {
    expect(moveGeometry('R')).toEqual({ axis: 'x', layers: [1], quarterTurns: -1 });
    expect(moveGeometry("L'")).toEqual({ axis: 'x', layers: [-1], quarterTurns: -1 });
    expect(moveGeometry('U2')).toEqual({ axis: 'y', layers: [1], quarterTurns: 2 });
    expect(moveGeometry('M')).toEqual({ axis: 'x', layers: [0], quarterTurns: 1 });
    expect(moveGeometry('Rw')).toEqual({ axis: 'x', layers: [0, 1], quarterTurns: -1 });
    expect(moveGeometry("z'")).toEqual({ axis: 'z', layers: [-1, 0, 1], quarterTurns: 1 });
    expect(() => moveGeometry('Q')).toThrow();
  });

  it('agrees with applyMoves when stickers are rotated with three.js', () => {
    const AXES = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
    const idx = new Map(STICKERS.map((s, i) => [`${s.pos.join()}|${s.normal.join()}`, i]));
    const r = (v: THREE.Vector3) => [Math.round(v.x), Math.round(v.y), Math.round(v.z)].map((n) => n + 0).join();
    // Colour each facelet uniquely, so the comparison sees every sticker.
    const labels = Array.from({ length: 54 }, (_, i) => String.fromCharCode(48 + i)).join('');
    for (const m of ALL_TOKENS) {
      const g = moveGeometry(m);
      const rot = new THREE.Matrix4().makeRotationAxis(AXES[g.axis], (g.quarterTurns * Math.PI) / 2);
      const expected: string[] = labels.split('');
      STICKERS.forEach((s, i) => {
        const coord = s.pos[{ x: 0, y: 1, z: 2 }[g.axis]] as -1 | 0 | 1;
        if (!g.layers.includes(coord)) return;
        const p = new THREE.Vector3(...s.pos).applyMatrix4(rot);
        const n = new THREE.Vector3(...s.normal).applyMatrix4(rot);
        expected[idx.get(`${r(p)}|${r(n)}`)!] = labels[i]!;
      });
      expect(applyMoves(labels, [m]), m).toBe(expected.join(''));
    }
  });
});

describe('cross-check with cubing.js KPuzzle', () => {
  let kpuzzle: KPuzzle;
  beforeAll(async () => {
    kpuzzle = await cube3x3x3.kpuzzle();
  });

  it('solved state matches', () => {
    expect(kpatternToFacelets(kpuzzle.defaultPattern())).toBe(SOLVED);
  });

  it('every single move matches', () => {
    for (const m of ALL_TOKENS) {
      expect(applyMoves(SOLVED, [m]), m).toBe(kpatternToFacelets(kpuzzle.defaultPattern().applyAlg(m)));
    }
  });

  it('random sequences match', () => {
    for (let i = 0; i < 100; i++) {
      const seq = randomMoves(25);
      expect(applyMoves(SOLVED, seq), seq.join(' ')).toBe(
        kpatternToFacelets(kpuzzle.defaultPattern().applyAlg(seq.join(' '))),
      );
    }
  });
});
