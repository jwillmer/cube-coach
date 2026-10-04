// Test-only: convert a cubing.js 3x3x3 KPattern into our facelet string, to cross-check the
// facelet model against cubing.js. Written from cubing.js's orbit layout (pieces[slot] = piece
// now in that slot); EDGES/CORNERS use the same names as our PieceId, CENTERS are U L F R B D.
import type { KPattern } from 'cubing/kpuzzle';
import { CORNERS, EDGES, pieceStickers } from './pieces';
import { CENTER_INDEX } from './facelets';

const CENTER_ORDER = ['U', 'L', 'F', 'R', 'B', 'D'] as const;

export function kpatternToFacelets(pattern: KPattern): string {
  const data = pattern.patternData;
  const out: string[] = Array.from({ length: 54 }, () => '?');
  const place = (names: readonly string[], orbit: 'EDGES' | 'CORNERS') => {
    const { pieces, orientation } = data[orbit]!;
    names.forEach((slot, s) => {
      const piece = names[pieces[s]!]!;
      const o = orientation[s]!;
      const n = piece.length;
      pieceStickers(slot as never).forEach((idx, k) => {
        out[idx] = piece[(k + o) % n]!;
      });
    });
  };
  place(EDGES, 'EDGES');
  place(CORNERS, 'CORNERS');
  const centers = data.CENTERS!.pieces;
  CENTER_ORDER.forEach((slot, s) => {
    out[CENTER_INDEX[slot]] = CENTER_ORDER[centers[s]!]!;
  });
  return out.join('');
}
