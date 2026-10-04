// Goals of the beginner's method. First layer = D face, last layer = U face.
import { type Facelets } from './facelets';
import { type PieceId, centersInPlace, coloursAt, locatePiece, pieceSolved } from './pieces';

export const GOAL_NAMES = [
  'solved',
  'daisy',
  'cross',
  'first-layer',
  'two-layers',
  'll-cross',
  'll-edges',
  'll-corners-position',
] as const;

export type GoalName = (typeof GOAL_NAMES)[number];

/** A named stage goal, a set of pieces that must be solved, or one exact cube picture. */
export type Goal = GoalName | { pieces: PieceId[] } | { state: Facelets };

const D_EDGES: PieceId[] = ['DF', 'DR', 'DB', 'DL'];
const D_CORNERS: PieceId[] = ['DRF', 'DFL', 'DLB', 'DBR'];
const MIDDLE_EDGES: PieceId[] = ['FR', 'FL', 'BR', 'BL'];
const U_EDGES: PieceId[] = ['UF', 'UR', 'UB', 'UL'];
const U_CORNERS: PieceId[] = ['UFR', 'URB', 'UBL', 'ULF'];

const allSolved = (f: Facelets, ids: PieceId[]) => ids.every((id) => pieceSolved(f, id));

function piecesFor(goal: GoalName): PieceId[] {
  switch (goal) {
    case 'cross':
      return D_EDGES;
    case 'first-layer':
      return [...D_EDGES, ...D_CORNERS];
    case 'two-layers':
    case 'll-cross':
    case 'll-corners-position':
      return [...D_EDGES, ...D_CORNERS, ...MIDDLE_EDGES];
    case 'll-edges':
      return [...D_EDGES, ...D_CORNERS, ...MIDDLE_EDGES, ...U_EDGES];
    case 'solved':
      return [...D_EDGES, ...D_CORNERS, ...MIDDLE_EDGES, ...U_EDGES, ...U_CORNERS];
    case 'daisy':
      return [];
  }
}

/** True if the cube, exactly as it is (no re-orienting), meets the goal. */
export function goalReached(f: Facelets, goal: Goal): boolean {
  // An exact picture may have moved centres (slice-move patterns), so compare it first.
  if (typeof goal !== 'string' && 'state' in goal) return f === goal.state;
  if (!centersInPlace(f)) return false;
  if (typeof goal !== 'string') return allSolved(f, goal.pieces);

  if (goal === 'daisy') {
    // Each D-colour edge sits in the U layer with its D colour facing up.
    return D_EDGES.every((id) => {
      const at = safeLocate(f, id);
      return at !== null && at.position[0] === 'U' && coloursAt(f, at.position)[0] === 'D';
    });
  }
  if (!allSolved(f, piecesFor(goal))) return false;
  switch (goal) {
    case 'll-cross':
      return U_EDGES.every((slot) => coloursAt(f, slot)[0] === 'U');
    case 'll-corners-position':
      return (
        allSolved(f, U_EDGES) && U_CORNERS.every((id) => safeLocate(f, id)?.position === id)
      );
    default:
      return true;
  }
}

function safeLocate(f: Facelets, id: PieceId) {
  try {
    return locatePiece(f, id);
  } catch {
    return null;
  }
}
