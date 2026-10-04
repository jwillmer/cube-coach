// The fixed algorithm set we teach (PLAN.md "The algorithm set we teach"), plus the helper that
// re-letters an algorithm for "hold this side in front" without a whole-cube rotation.

export const TRIGGER = "R U R' U'";
export const EDGE_RIGHT = "U R U' R' U' F' U F";
export const EDGE_LEFT = "U' L' U L U F U' F'";
export const LL_CROSS = "F R U R' U' F'";
export const LL_EDGES = "R U R' U R U2 R'";
export const LL_CORNERS_POSITION = "U R U' L' U R' U' L";
export const LL_CORNERS_TWIST = "R' D' R D";

export type Side = 'F' | 'R' | 'B' | 'L';
export const SIDES: readonly Side[] = ['F', 'R', 'B', 'L'];

/** The side to the right of `s` when `s` faces you (top stays on top). */
export const RIGHT_OF: Record<Side, Side> = { F: 'R', R: 'B', B: 'L', L: 'F' };
export const LEFT_OF: Record<Side, Side> = { F: 'L', L: 'B', B: 'R', R: 'F' };
const OPPOSITE: Record<Side, Side> = { F: 'B', B: 'F', R: 'L', L: 'R' };

/**
 * The algorithm as you would turn it holding side `front` towards you, written in the fixed
 * orientation (U stays up). E.g. heldWithFront("R U R' U'", 'L') → "F U F' U'".
 */
export function heldWithFront(alg: string, front: Side): string {
  const map: Record<string, string> = {
    F: front,
    R: RIGHT_OF[front],
    L: LEFT_OF[front],
    B: OPPOSITE[front],
  };
  return alg.replace(/[FRLB]/g, (c) => map[c]!);
}

/** "", "U", "U2" or "U'" for n quarter turns of U (clockwise seen from the top). */
export function uTurn(n: number): string {
  return ['', 'U', 'U2', "U'"][((n % 4) + 4) % 4]!;
}

export function repeat(alg: string, times: number): string {
  return Array.from({ length: times }, () => alg).join(' ');
}
