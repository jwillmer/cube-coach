// Move notation and the 54-facelet move model.
//
// Parsing uses cubing.js (`cubing/alg`), so repetitions like "(R U)3" and commutators work too.
// Applying moves uses a small synchronous permutation model derived from the same geometry the
// renderer uses (see moveGeometry); tests cross-check it against cubing.js's KPuzzle.

import { Alg, Move } from 'cubing/alg';
import { type Axis, STICKERS, axisIndex, rotate, stickerAt } from './geometry';
import type { Facelets } from './facelets';

type Layer = -1 | 0 | 1;

export interface MoveGeometry {
  axis: Axis;
  /** Layers turned, as coordinates along `axis` (x: R=+1/L=-1, y: U=+1/D=-1, z: F=+1/B=-1). */
  layers: Layer[];
  /** Rotation about +axis by the right-hand rule, in quarter turns (2 = half turn). */
  quarterTurns: 1 | 2 | -1;
}

/** Base family → axis, layers and the right-hand quarter-turn direction of the plain move. */
const FAMILIES: Record<string, { axis: Axis; layers: Layer[]; dir: 1 | -1 }> = {
  U: { axis: 'y', layers: [1], dir: -1 },
  D: { axis: 'y', layers: [-1], dir: 1 },
  R: { axis: 'x', layers: [1], dir: -1 },
  L: { axis: 'x', layers: [-1], dir: 1 },
  F: { axis: 'z', layers: [1], dir: -1 },
  B: { axis: 'z', layers: [-1], dir: 1 },
  M: { axis: 'x', layers: [0], dir: 1 },
  E: { axis: 'y', layers: [0], dir: 1 },
  S: { axis: 'z', layers: [0], dir: -1 },
  x: { axis: 'x', layers: [-1, 0, 1], dir: -1 },
  y: { axis: 'y', layers: [-1, 0, 1], dir: -1 },
  z: { axis: 'z', layers: [-1, 0, 1], dir: -1 },
  Uw: { axis: 'y', layers: [0, 1], dir: -1 },
  Dw: { axis: 'y', layers: [-1, 0], dir: 1 },
  Rw: { axis: 'x', layers: [0, 1], dir: -1 },
  Lw: { axis: 'x', layers: [-1, 0], dir: 1 },
  Fw: { axis: 'z', layers: [0, 1], dir: -1 },
  Bw: { axis: 'z', layers: [-1, 0], dir: 1 },
};

/** Lowercase wide notation (r, u, …) is normalised to the Rw form. */
const LOWER_WIDE: Record<string, string> = {
  u: 'Uw',
  d: 'Dw',
  r: 'Rw',
  l: 'Lw',
  f: 'Fw',
  b: 'Bw',
};

const TOKEN_RE = /^([UDRLFBMESxyz]w?)(2'|2|')?$/;

/** Split a normalised token into family and amount (1, 2, -1, -2). */
function splitToken(token: string): { family: string; amount: 1 | 2 | -1 | -2 } {
  const m = TOKEN_RE.exec(token);
  if (!m || !(m[1]! in FAMILIES)) throw new Error(`"${token}" is not a move this app knows.`);
  const suffix = m[2] ?? '';
  const amount = suffix === '' ? 1 : suffix === "'" ? -1 : suffix === '2' ? 2 : -2;
  return { family: m[1]!, amount };
}

function makeToken(family: string, amount: number): string | null {
  const a = ((amount % 4) + 4) % 4;
  if (a === 0) return null;
  return family + (a === 1 ? '' : a === 2 ? '2' : "'");
}

function normaliseMove(move: Move, original: string): string {
  if (move.innerLayer !== undefined || move.outerLayer !== undefined) {
    throw new Error(
      `"${move.toString()}" uses numbered layers, which this app does not support (in "${original}").`,
    );
  }
  const family = LOWER_WIDE[move.family] ?? move.family;
  if (!(family in FAMILIES)) {
    throw new Error(
      `"${move.family}" is not a move. Use U D L R F B, M E S, x y z or wide moves like Rw (in "${original}").`,
    );
  }
  const amount = move.amount;
  if (amount === 2 || amount === -2) return family + (amount === 2 ? '2' : "2'");
  return makeToken(family, amount) ?? '';
}

/**
 * Parse a move string into normalised tokens, e.g. "(R U r')2" → ["R","U","Rw'","R","U","Rw'"].
 * Tokens look like `R`, `R'`, `R2`, `R2'`, `Rw`, `M`, `x`. Throws an Error with a readable message.
 */
export function parseMoves(alg: string): string[] {
  let parsed: Alg;
  try {
    parsed = new Alg(alg);
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    throw new Error(`Could not read the moves "${alg.trim()}": ${detail}`);
  }
  const tokens: string[] = [];
  for (const leaf of parsed.experimentalExpand()) {
    if (leaf instanceof Move) {
      const t = normaliseMove(leaf, alg.trim());
      if (t) tokens.push(t);
    }
    // Pauses, comments and newlines carry no moves.
  }
  return tokens;
}

/** Inverse of a single normalised token. */
export function invertMove(token: string): string {
  const { family, amount } = splitToken(token);
  // A half turn is its own inverse; keep it as plain "R2" for beginners.
  if (amount === 2 || amount === -2) return `${family}2`;
  return makeToken(family, -amount)!;
}

/** Inverse sequence: reversed order, each move inverted. */
export function invertMoves(moves: string[]): string[] {
  return moves.slice().reverse().map(invertMove);
}

/** Cancel / merge adjacent turns of the same family (R R → R2, R R' → nothing). */
export function simplifyMoves(moves: string[]): string[] {
  const stack: { family: string; amount: number }[] = [];
  for (const token of moves) {
    const { family, amount } = splitToken(token);
    const top = stack[stack.length - 1];
    if (top && top.family === family) {
      top.amount = (((top.amount + amount) % 4) + 4) % 4;
      if (top.amount === 0) stack.pop();
    } else {
      stack.push({ family, amount: ((amount % 4) + 4) % 4 });
    }
  }
  return stack.map((m) => makeToken(m.family, m.amount)!);
}

/** Axis, layers and direction of a move, for animating it in the renderer. */
export function moveGeometry(move: string): MoveGeometry {
  const { family, amount } = splitToken(move);
  const f = FAMILIES[family]!;
  const quarterTurns = amount === 2 || amount === -2 ? 2 : ((f.dir * amount) as 1 | -1);
  return { axis: f.axis, layers: [...f.layers], quarterTurns };
}

// --- permutation model ---------------------------------------------------------------------

/** perm[j] = i means: after the move, facelet j shows what facelet i showed before. */
type Perm = number[];
const permCache = new Map<string, Perm>();

function permFor(token: string): Perm {
  let perm = permCache.get(token);
  if (perm) return perm;
  const { axis, layers, quarterTurns } = moveGeometry(token);
  const ai = axisIndex(axis);
  perm = STICKERS.map((_, i) => i);
  STICKERS.forEach((s, i) => {
    if (!layers.includes(s.pos[ai] as Layer)) return;
    const j = stickerAt(rotate(s.pos, axis, quarterTurns), rotate(s.normal, axis, quarterTurns));
    perm![j] = i;
  });
  permCache.set(token, perm);
  return perm;
}

/** Apply moves (token array or move string) to a facelet string. */
export function applyMoves(f: Facelets, moves: string[] | string): Facelets {
  const tokens = typeof moves === 'string' ? parseMoves(moves) : moves;
  let cur = f;
  for (const t of tokens) {
    const perm = permFor(t);
    let next = '';
    for (let j = 0; j < 54; j++) next += cur[perm[j]!];
    cur = next;
  }
  return cur;
}
