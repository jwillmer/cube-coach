// Sticker geometry for the 54-facelet model.
//
// Frame (right-handed, same as the Three.js renderer):
//   x = R(+1) / L(-1), y = U(+1) / D(-1), z = F(+1) / B(-1).
// Facelet order is Kociemba's URFDLB: U1..U9, R1..R9, F1..F9, D1..D9, L1..L9, B1..B9, each face
// read row by row as seen when looking straight at that face in the usual net:
//   U: B edge on top, L on the left      R: U on top, F on the left
//   F: U on top, L on the left           D: F edge on top, L on the left
//   L: U on top, B on the left           B: U on top, R on the left

export type Face = 'U' | 'R' | 'F' | 'D' | 'L' | 'B';
export const FACES: readonly Face[] = ['U', 'R', 'F', 'D', 'L', 'B'];

export type Vec3 = readonly [number, number, number];

export interface Sticker {
  /** Cubie position, each coordinate in -1 | 0 | 1. */
  pos: Vec3;
  /** Outward normal of the sticker (unit axis vector). */
  normal: Vec3;
}

export const FACE_NORMAL: Record<Face, Vec3> = {
  U: [0, 1, 0],
  R: [1, 0, 0],
  F: [0, 0, 1],
  D: [0, -1, 0],
  L: [-1, 0, 0],
  B: [0, 0, -1],
};

function stickerPos(face: Face, row: number, col: number): Vec3 {
  switch (face) {
    case 'U':
      return [col - 1, 1, row - 1];
    case 'R':
      return [1, 1 - row, 1 - col];
    case 'F':
      return [col - 1, 1 - row, 1];
    case 'D':
      return [col - 1, -1, 1 - row];
    case 'L':
      return [-1, 1 - row, col - 1];
    case 'B':
      return [1 - col, 1 - row, -1];
  }
}

/** Position and normal of every facelet, indexed 0..53. */
export const STICKERS: readonly Sticker[] = FACES.flatMap((face) =>
  Array.from({ length: 9 }, (_, i) => ({
    pos: stickerPos(face, Math.floor(i / 3), i % 3),
    normal: FACE_NORMAL[face],
  })),
);

const key = (pos: Vec3, normal: Vec3) => `${pos.join(',')}|${normal.join(',')}`;
const STICKER_INDEX = new Map(STICKERS.map((s, i) => [key(s.pos, s.normal), i]));

/** Facelet index of the sticker at `pos` facing `normal` (throws if none). */
export function stickerAt(pos: Vec3, normal: Vec3): number {
  const i = STICKER_INDEX.get(key(pos, normal));
  if (i === undefined) throw new Error(`No sticker at ${key(pos, normal)}`);
  return i;
}

export type Axis = 'x' | 'y' | 'z';
const AXIS_INDEX: Record<Axis, 0 | 1 | 2> = { x: 0, y: 1, z: 2 };

export function axisIndex(axis: Axis): 0 | 1 | 2 {
  return AXIS_INDEX[axis];
}

/** Rotate an integer vector by quarterTurns·90° about +axis (right-hand rule). */
export function rotate(v: Vec3, axis: Axis, quarterTurns: number): Vec3 {
  const n = ((quarterTurns % 4) + 4) % 4;
  let [x, y, z] = v;
  for (let i = 0; i < n; i++) {
    if (axis === 'x') [y, z] = [-z, y];
    else if (axis === 'y') [x, z] = [z, -x];
    else [x, y] = [-y, x];
  }
  // Normalise -0 to 0 so keys stay stable.
  return [x + 0, y + 0, z + 0];
}
