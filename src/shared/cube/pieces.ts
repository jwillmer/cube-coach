import { type Face, FACE_NORMAL, type Vec3, stickerAt } from './geometry';
import { CENTER_INDEX, type Facelets } from './facelets';

/** Edge and corner names = their home position. Order and names follow cubing.js. */
export const EDGES = ['UF', 'UR', 'UB', 'UL', 'DF', 'DR', 'DB', 'DL', 'FR', 'FL', 'BR', 'BL'] as const;
export const CORNERS = ['UFR', 'URB', 'UBL', 'ULF', 'DRF', 'DFL', 'DLB', 'DBR'] as const;
export const PIECES = [...EDGES, ...CORNERS] as const;

export type EdgeId = (typeof EDGES)[number];
export type CornerId = (typeof CORNERS)[number];
export type PieceId = EdgeId | CornerId;

function faces(id: string): Face[] {
  return id.split('') as Face[];
}

function piecePos(id: string): Vec3 {
  const p = [0, 0, 0];
  for (const face of faces(id)) {
    const n = FACE_NORMAL[face];
    for (let k = 0; k < 3; k++) p[k]! += n[k]!;
  }
  return p as unknown as Vec3;
}

const STICKER_TABLE = new Map<PieceId, number[]>(
  PIECES.map((id) => [id, faces(id).map((face) => stickerAt(piecePos(id), FACE_NORMAL[face]))]),
);

const FACELET_PIECE: (PieceId | 'center')[] = Array.from({ length: 54 }, () => 'center');
for (const [id, stickers] of STICKER_TABLE) for (const i of stickers) FACELET_PIECE[i] = id;

export function isPieceId(s: string): s is PieceId {
  return (PIECES as readonly string[]).includes(s);
}

/**
 * Facelet indices of the piece slot `position`, in the order of the letters of its name
 * (e.g. "UFR" → [U sticker, F sticker, R sticker]).
 */
export function pieceStickers(position: PieceId): number[] {
  return [...STICKER_TABLE.get(position)!];
}

/** Which piece slot a facelet belongs to, or 'center'. */
export function pieceAtFacelet(index: number): PieceId | 'center' {
  const p = FACELET_PIECE[index];
  if (p === undefined) throw new Error(`Facelet index ${index} is out of range (0..53).`);
  return p;
}

/** The piece's colours as currently seen in slot `position`, in the slot's sticker order. */
export function coloursAt(f: Facelets, position: PieceId): string {
  return pieceStickers(position)
    .map((i) => f[i])
    .join('');
}

const sorted = (s: string) => s.split('').sort().join('');

/**
 * Where piece `id` currently is. `oriented` uses the usual convention: the piece's U/D colour
 * (for middle-layer edges: its F/B colour) is on the slot's first-named face.
 * Throws if the piece is not on the cube (only possible for invalid, painted cubes).
 */
export function locatePiece(f: Facelets, id: PieceId): { position: PieceId; oriented: boolean } {
  const want = sorted(id);
  for (const position of PIECES) {
    if (position.length !== id.length) continue;
    const seen = coloursAt(f, position);
    if (sorted(seen) === want) return { position, oriented: seen[0] === id[0] };
  }
  throw new Error(`Piece ${id} is not on the cube.`);
}

/** Piece `id` is in its home slot with every sticker matching. */
export function pieceSolved(f: Facelets, id: PieceId): boolean {
  return coloursAt(f, id) === id;
}

/** All six centres are where they belong (no slice moves / rotations left over). */
export function centersInPlace(f: Facelets): boolean {
  return (Object.entries(CENTER_INDEX) as [string, number][]).every(([face, i]) => f[i] === face);
}
