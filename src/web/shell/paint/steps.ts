// The guided "copy your real cube" flow: which side is painted at each step, how the real cube
// is held for it, and the pure helpers the UI uses. A painted cube is a 54-character string in
// facelet order where UNKNOWN marks a sticker not painted yet.
//
// Order: the four sides first (turn the whole cube to the left each time, the start colour stays
// at the bottom), then the top (tip it towards you) and the bottom (tip it away twice). That is
// six re-grips in total, all of them whole-cube turns a beginner can do without thinking.
// Each step's rotation brings that side to the front exactly as the facelet order reads it, so
// the 3×3 grid on screen maps 1:1 onto the side's nine facelets.
import { CENTER_INDEX, type Face, SOLVED, applyMoves, invertMoves, parseMoves, simplifyMoves } from '@shared/cube';

export const UNKNOWN = '?';

/** Sides in painting order. Index 6 (= STEPS.length) is the summary. */
export const STEPS: readonly Face[] = ['F', 'R', 'B', 'L', 'U', 'D'];
export const SUMMARY = STEPS.length;

/** Whole-cube rotation (from the home grip) that brings each side to the front. */
export const ROTATION: Record<Face, string> = { F: '', R: 'y', B: 'y2', L: "y'", U: "x'", D: 'x' };

/** First facelet index of each side. */
export const OFFSET: Record<Face, number> = { U: 0, R: 9, F: 18, D: 27, L: 36, B: 45 };

const CENTRES = new Set<number>(Object.values(CENTER_INDEX));
export const isCentre = (i: number) => CENTRES.has(i);

/** Only the centres known. */
export function blankPaint(): string {
  return SOLVED.split('')
    .map((c, i) => (CENTRES.has(i) ? c : UNKNOWN))
    .join('');
}

export function stepRotation(step: number): string[] {
  const face = STEPS[step];
  return face ? parseMoves(ROTATION[face]) : [];
}

/** Whole-cube turns that take the cube from the grip of step `from` to the grip of step `to`. */
export function transition(from: number, to: number): string[] {
  return simplifyMoves([...invertMoves(stepRotation(from)), ...stepRotation(to)]);
}

/** Which centre is on top / front / right while painting `step` (or in the home grip). */
export function grip(step: number): { front: Face; top: Face; right: Face } {
  const f = applyMoves(SOLVED, stepRotation(step));
  return { top: f[4] as Face, right: f[13] as Face, front: f[22] as Face };
}

export function setSticker(paint: string, index: number, value: string): string {
  return paint.slice(0, index) + value + paint.slice(index + 1);
}

/** Nine stickers of one side, in the order they are seen when that side faces you. */
export function sideOf(paint: string, face: Face): string[] {
  return paint.slice(OFFSET[face], OFFSET[face] + 9).split('');
}

export function unknownOn(paint: string, face: Face): number {
  return sideOf(paint, face).filter((c) => c === UNKNOWN).length;
}

/** Colours painted more than nine times (a real cube has nine of each). */
export function overPainted(paint: string): { face: Face; count: number }[] {
  const out: { face: Face; count: number }[] = [];
  for (const face of STEPS) {
    const count = paint.split('').filter((c) => c === face).length;
    if (count > 9) out.push({ face, count });
  }
  return out;
}

/** Sides that touch a piece slot like "UF" or "DRF" (from validate's message). */
export function sidesOfSlot(slot: string): Face[] {
  return slot.split('').filter((c): c is Face => (STEPS as readonly string[]).includes(c));
}
