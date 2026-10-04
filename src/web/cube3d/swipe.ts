// Swipe-to-turn: map a drag on a sticker to a move in standard notation.
//
// Written for Cube Coach (idea as in pengfeiw/rubiks-cube, MIT — no code copied): a turn about
// axis A moves the touched point p with velocity A × p. Of the two axes lying in the sticker's
// plane, pick the one whose on-screen motion of p best lines up with the drag; its sign gives
// the direction, and the touched cubie's coordinate on that axis gives the layer.

export type Vec3 = readonly [number, number, number];
export type Vec2 = readonly [number, number];
type Axis = 'x' | 'y' | 'z';

const AXES: Record<Axis, Vec3> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const AXIS_INDEX: Record<Axis, 0 | 1 | 2> = { x: 0, y: 1, z: 2 };

/**
 * Move family that turns layer `layer` (-1 | 0 | 1) of `axis`, and the right-hand direction
 * (about +axis) of its plain, unprimed turn. Matches src/shared/cube/moves.ts.
 */
const LAYER_FAMILY: Record<Axis, Record<string, { family: string; dir: 1 | -1 }>> = {
  x: { '1': { family: 'R', dir: -1 }, '0': { family: 'M', dir: 1 }, '-1': { family: 'L', dir: 1 } },
  y: { '1': { family: 'U', dir: -1 }, '0': { family: 'E', dir: 1 }, '-1': { family: 'D', dir: 1 } },
  z: { '1': { family: 'F', dir: -1 }, '0': { family: 'S', dir: -1 }, '-1': { family: 'B', dir: 1 } },
};

const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** The move that rotates layer `layer` of `axis` by a quarter turn in direction `sign` (+1 = right-hand about +axis). */
export function layerMove(axis: Axis, layer: number, sign: 1 | -1): string {
  const f = LAYER_FAMILY[axis][String(layer)];
  if (!f) throw new Error(`No layer ${layer} on axis ${axis}`);
  return sign === f.dir ? f.family : `${f.family}'`;
}

/**
 * Pick the move for a drag that started on a sticker.
 * @param pos     cubie position of the sticker (each coordinate -1 | 0 | 1)
 * @param normal  outward unit normal of the sticker
 * @param drag    drag vector in screen pixels (x right, y down)
 * @param project world point → screen pixels (x right, y down)
 * @returns the move token (e.g. "R", "U'", "M"), or null when the drag is degenerate
 */
export function swipeToMove(
  pos: Vec3,
  normal: Vec3,
  drag: Vec2,
  project: (p: Vec3) => Vec2,
): string | null {
  const dragLen = Math.hypot(drag[0], drag[1]);
  if (dragLen === 0) return null;
  // The touched point on the sticker's surface (cubies are 1 apart, faces at ±1.5).
  const p: Vec3 = [pos[0] + normal[0] / 2, pos[1] + normal[1] / 2, pos[2] + normal[2] / 2];
  const p0 = project(p);
  let best: { axis: Axis; score: number } | null = null;
  for (const axis of ['x', 'y', 'z'] as Axis[]) {
    if (normal[AXIS_INDEX[axis]] !== 0) continue; // turning about the normal can't be swiped
    const v = cross(AXES[axis], p);
    const eps = 0.05;
    const p1 = project([p[0] + v[0] * eps, p[1] + v[1] * eps, p[2] + v[2] * eps]);
    const sx = p1[0] - p0[0];
    const sy = p1[1] - p0[1];
    const sLen = Math.hypot(sx, sy);
    if (sLen < 1e-9) continue;
    const score = (sx * drag[0] + sy * drag[1]) / (sLen * dragLen); // cosine, signed
    if (!best || Math.abs(score) > Math.abs(best.score)) best = { axis, score };
  }
  if (!best || best.score === 0) return null;
  const sign: 1 | -1 = best.score > 0 ? 1 : -1;
  return layerMove(best.axis, pos[AXIS_INDEX[best.axis]], sign);
}
