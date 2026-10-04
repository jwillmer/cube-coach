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
 * @param minLead ambiguity guard: when the runner-up axis scores within this fraction of the
 *                best one (e.g. 0.15 = 15 %), the drag is too diagonal to tell; returns null so the
 *                caller can wait for more movement. 0 (default) always decides.
 * @returns the move token (e.g. "R", "U'", "M"), or null when the drag is degenerate/ambiguous
 */
export function swipeToMove(
  pos: Vec3,
  normal: Vec3,
  drag: Vec2,
  project: (p: Vec3) => Vec2,
  minLead = 0,
): string | null {
  const dragLen = Math.hypot(drag[0], drag[1]);
  if (dragLen === 0) return null;
  // The touched point on the sticker's surface (cubies are 1 apart, faces at ±1.5).
  const p: Vec3 = [pos[0] + normal[0] / 2, pos[1] + normal[1] / 2, pos[2] + normal[2] / 2];
  const p0 = project(p);
  let best: { axis: Axis; score: number } | null = null;
  let second = 0;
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
    if (!best || Math.abs(score) > Math.abs(best.score)) {
      if (best) second = Math.abs(best.score);
      best = { axis, score };
    } else second = Math.max(second, Math.abs(score));
  }
  if (!best || best.score === 0) return null;
  if (minLead > 0 && second >= Math.abs(best.score) * (1 - minLead)) return null;
  const sign: 1 | -1 = best.score > 0 ? 1 : -1;
  return layerMove(best.axis, pos[AXIS_INDEX[best.axis]], sign);
}

// --- hit-testing ------------------------------------------------------------------------------

/** Half size of the cube (3 cubies, 1 apart). */
export const CUBE_HALF = 1.5;
/** Turn zone: a box 1.25× the cube, so presses on gaps, edges or just beside a sticker still turn. */
export const TURN_ZONE_HALF = CUBE_HALF * 1.25;

/** Where a ray enters an axis-aligned box centred on the origin, or null if it misses it. */
export function rayBoxEntry(
  origin: Vec3,
  dir: Vec3,
  half: number,
): { point: Vec3; normal: Vec3 } | null {
  let tNear = -Infinity;
  let tFar = Infinity;
  let axis = -1;
  let side = 0;
  for (let i = 0; i < 3; i++) {
    const o = origin[i]!;
    const d = dir[i]!;
    if (Math.abs(d) < 1e-12) {
      if (o < -half || o > half) return null;
      continue;
    }
    let t1 = (-half - o) / d;
    let t2 = (half - o) / d;
    let s = -1; // face hit at t1
    if (t1 > t2) {
      [t1, t2] = [t2, t1];
      s = 1;
    }
    if (t1 > tNear) {
      tNear = t1;
      axis = i;
      side = s;
    }
    tFar = Math.min(tFar, t2);
    if (tNear > tFar) return null;
  }
  if (axis < 0 || tNear < 0) return null; // origin inside the box: no entry face
  const point: Vec3 = [origin[0] + dir[0] * tNear, origin[1] + dir[1] * tNear, origin[2] + dir[2] * tNear];
  const normal = [0, 0, 0] as [number, number, number];
  normal[axis] = side;
  return { point, normal };
}

/**
 * The sticker a press "means": the ray hits the cube (anywhere — sticker, gap or edge), or the
 * 1.25× turn zone around it, in which case the hit maps onto the nearest real face and the
 * nearest sticker on it. Null when the press is clearly outside (→ orbit).
 */
export function pickSticker(
  origin: Vec3,
  dir: Vec3,
): { pos: Vec3; normal: Vec3; margin: boolean } | null {
  let hit = rayBoxEntry(origin, dir, CUBE_HALF);
  const margin = !hit;
  if (!hit) hit = rayBoxEntry(origin, dir, TURN_ZONE_HALF);
  if (!hit) return null;
  const { point, normal } = hit;
  const pos = point.map((c, i) =>
    normal[i] !== 0 ? normal[i]! : Math.max(-1, Math.min(1, Math.round(c))) || 0,
  ) as unknown as Vec3;
  return { pos, normal, margin };
}
