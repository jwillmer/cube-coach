// Tiny IDA* over face turns that tracks only a few stickers. A single sticker's facelet index
// tells where its piece is and which way round, so "piece X is here, that way up" is just
// "sticker s is at index i". Used for the daisy and the direct cross, where a short intuitive
// move sequence is wanted rather than an algorithm.
import { applyMoves } from '../cube';

const FACES = ['U', 'D', 'R', 'L', 'F', 'B'] as const;
const OPPOSITE_INDEX = [1, 0, 3, 2, 5, 4];
export const FACE_TURNS: string[] = FACES.flatMap((f) => [f, `${f}2`, `${f}'`]);

// A 54-char string of distinct characters; applying a move shows where each sticker goes.
const IDENTITY = Array.from({ length: 54 }, (_, i) => String.fromCharCode(0x100 + i)).join('');

/** DEST[m][i] = facelet index the sticker at index i moves to under FACE_TURNS[m]. */
const DEST: Int8Array[] = FACE_TURNS.map((m) => {
  const after = applyMoves(IDENTITY, [m]);
  const dest = new Int8Array(54);
  for (let j = 0; j < 54; j++) dest[after.charCodeAt(j) - 0x100] = j;
  return dest;
});

const distCache = new Map<string, Int8Array>();

/** Fewest face turns that bring a sticker at each index into `goal` (-1 = unreachable). */
function distanceTable(goal: readonly number[]): Int8Array {
  const key = [...goal].sort((a, b) => a - b).join(',');
  let dist = distCache.get(key);
  if (dist) return dist;
  dist = new Int8Array(54).fill(-1);
  let frontier = [...goal];
  for (const g of goal) dist[g] = 0;
  for (let d = 1; frontier.length > 0; d++) {
    const next: number[] = [];
    for (const i of frontier) {
      for (const dest of DEST) {
        const j = dest[i]!;
        if (dist[j] === -1) {
          dist[j] = d;
          next.push(j);
        }
      }
    }
    frontier = next;
  }
  distCache.set(key, dist);
  return dist;
}

export interface Target {
  /** Facelet index the tracked sticker is at now. */
  at: number;
  /** Indices it may end on. */
  goal: readonly number[];
}

/**
 * Shortest face-turn sequence (≤ maxDepth) that brings every tracked sticker into its goal,
 * or null. `minDepth` lets a caller run several searches with a shared, growing bound.
 */
export function searchStickers(targets: Target[], maxDepth: number, minDepth = 0): string[] | null {
  const tables = targets.map((t) => distanceTable(t.goal));
  const start = targets.map((t) => t.at);
  if (start.some((p, k) => tables[k]![p]! < 0)) return null;
  const path: number[] = [];

  const h = (pos: number[]) => {
    let m = 0;
    for (let k = 0; k < pos.length; k++) m = Math.max(m, tables[k]![pos[k]!]!);
    return m;
  };

  const dfs = (pos: number[], depth: number, bound: number, lastFace: number): boolean => {
    const est = h(pos);
    if (est === 0) return true;
    if (depth + est > bound) return false;
    for (let m = 0; m < DEST.length; m++) {
      const face = Math.floor(m / 3);
      if (face === lastFace) continue;
      // Turns of opposite faces commute: only allow them in one order.
      if (lastFace >= 0 && OPPOSITE_INDEX[face] === lastFace && face < lastFace) continue;
      const dest = DEST[m]!;
      path.push(m);
      if (dfs(pos.map((p) => dest[p]!), depth + 1, bound, face)) return true;
      path.pop();
    }
    return false;
  };

  for (let bound = Math.max(minDepth, h(start)); bound <= maxDepth; bound++) {
    if (dfs(start, 0, bound, -1)) return path.map((m) => FACE_TURNS[m]!);
  }
  return null;
}
