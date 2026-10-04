// Checks whether a (painted) facelet string is a cube that can actually be solved.
// The checks follow the idea of min2phase.js `verify` (Chen Shuang, MIT licence option):
// colour counts, every piece present once, edge flip sum, corner twist sum, permutation parity.
// Rewritten here for the cubing.js piece naming used in this app.

import { CENTER_INDEX, type Facelets } from './facelets';
import { CORNERS, EDGES, type PieceId, coloursAt } from './pieces';

export type ValidationCode =
  | 'colour-count'
  | 'missing-piece'
  | 'edge-flip'
  | 'corner-twist'
  | 'parity'
  | 'centers';

export type ValidationResult = { ok: true } | { ok: false; code: ValidationCode; message: string };

const FACES = ['U', 'R', 'F', 'D', 'L', 'B'] as const;
const sorted = (s: string) => s.split('').sort().join('');

function fail(code: ValidationCode, message: string): ValidationResult {
  return { ok: false, code, message };
}

/** Parity of a permutation given as array (0 = even, 1 = odd). */
function parity(perm: number[]): number {
  let p = 0;
  const seen = perm.map(() => false);
  for (let i = 0; i < perm.length; i++) {
    if (seen[i]) continue;
    let len = 0;
    for (let j = i; !seen[j]; j = perm[j]!) {
      seen[j] = true;
      len++;
    }
    p ^= (len - 1) & 1;
  }
  return p;
}

/** Find the piece (and twist) whose colours match `seen` as a rotation. */
function identify(
  seen: string,
  pieces: readonly PieceId[],
): { index: number; twist: number } | { index: -1; twist: 0 } {
  const want = sorted(seen);
  for (let index = 0; index < pieces.length; index++) {
    const id = pieces[index]!;
    if (sorted(id) !== want) continue;
    // twist = how far the piece's own colour order is rotated in this slot.
    for (let t = 0; t < id.length; t++) {
      const rotated = id.slice(id.length - t) + id.slice(0, id.length - t);
      if (rotated === seen) return { index, twist: t };
    }
    return { index: -1, twist: 0 }; // right colours, mirrored order: not a real piece
  }
  return { index: -1, twist: 0 };
}

export function validate(f: Facelets): ValidationResult {
  if (f.length !== 54 || !/^[URFDLB]*$/.test(f)) {
    return fail('colour-count', 'The cube needs exactly 54 stickers, each with one of the six colours.');
  }
  for (const face of FACES) {
    const n = f.split('').filter((c) => c === face).length;
    if (n !== 9) {
      return fail(
        'colour-count',
        `Each colour must appear exactly 9 times, but one colour appears ${n} times. Check the stickers you painted.`,
      );
    }
  }
  for (const face of FACES) {
    if (f[CENTER_INDEX[face]] !== face) {
      return fail(
        'centers',
        'The centre stickers are not in their normal places. Hold the cube the usual way so each centre matches its face.',
      );
    }
  }

  const edgePerm: number[] = [];
  let flip = 0;
  for (const slot of EDGES) {
    const seen = coloursAt(f, slot);
    const { index, twist } = identify(seen, EDGES);
    if (index < 0 || edgePerm.includes(index)) {
      return fail(
        'missing-piece',
        `There is an edge with colours that cannot exist together, or one edge appears twice (at ${slot}). Check the two stickers of each edge.`,
      );
    }
    edgePerm.push(index);
    flip += twist;
  }

  const cornerPerm: number[] = [];
  let twistSum = 0;
  for (const slot of CORNERS) {
    const seen = coloursAt(f, slot);
    const { index, twist } = identify(seen, CORNERS);
    if (index < 0 || cornerPerm.includes(index)) {
      return fail(
        'missing-piece',
        `There is a corner with colours that cannot exist together, or one corner appears twice (at ${slot}). Check the three stickers of each corner.`,
      );
    }
    cornerPerm.push(index);
    twistSum += twist;
  }

  if (flip % 2 !== 0) {
    return fail(
      'edge-flip',
      'One edge is flipped the wrong way round. A real cube cannot get like this by turning — maybe a sticker was painted wrong, or the edge was popped out and put back flipped.',
    );
  }
  if (twistSum % 3 !== 0) {
    return fail(
      'corner-twist',
      'One corner is twisted. A real cube cannot get like this by turning — maybe a sticker was painted wrong, or the corner was twisted by hand.',
    );
  }
  if (parity(edgePerm) !== parity(cornerPerm)) {
    return fail(
      'parity',
      'Two pieces are swapped in a way turning cannot do. Maybe two stickers were painted the wrong way round, or pieces were taken out and put back.',
    );
  }
  return { ok: true };
}
