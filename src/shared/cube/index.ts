// Cube core: the single source of truth for cube logic (browser and Node, no DOM).
export { type Facelets, SOLVED, CENTER_INDEX, isFaceletString } from './facelets';
export {
  type MoveGeometry,
  parseMoves,
  invertMove,
  invertMoves,
  simplifyMoves,
  moveGeometry,
  applyMoves,
} from './moves';
export {
  type PieceId,
  type EdgeId,
  type CornerId,
  EDGES,
  CORNERS,
  PIECES,
  isPieceId,
  pieceStickers,
  pieceAtFacelet,
  locatePiece,
  pieceSolved,
  centersInPlace,
} from './pieces';
export { type ValidationCode, type ValidationResult, validate } from './validate';
export { type Goal, type GoalName, GOAL_NAMES, goalReached } from './goals';
export { randomScramble } from './scramble';
export { type Face, FACES, STICKERS, type Sticker } from './geometry';

/**
 * Prepare the cube core. Everything is synchronous already, so this resolves immediately;
 * call it once at startup anyway so a future async backend (e.g. cubing.js KPuzzle) can be
 * swapped in without touching callers.
 */
export async function initCube(): Promise<void> {}
