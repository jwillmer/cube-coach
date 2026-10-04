// Move families shown in the move bar and the legend, with their keyboard key.
import type { Face } from '@shared/cube';

export interface MoveFamily {
  move: string;
  key: string;
  /** Face whose colour marks this move (outer layers only). */
  face?: Face;
}

export const MOVE_FAMILIES: readonly MoveFamily[] = [
  { move: 'U', key: 'U', face: 'U' },
  { move: 'D', key: 'D', face: 'D' },
  { move: 'R', key: 'R', face: 'R' },
  { move: 'L', key: 'L', face: 'L' },
  { move: 'F', key: 'F', face: 'F' },
  { move: 'B', key: 'B', face: 'B' },
  { move: 'M', key: 'M' },
  { move: 'E', key: 'E' },
  { move: 'S', key: 'S' },
  { move: 'x', key: 'X' },
  { move: 'y', key: 'Y' },
  { move: 'z', key: 'Z' },
];

export const KEY_TO_MOVE: Record<string, string> = Object.fromEntries(
  MOVE_FAMILIES.map((f) => [f.key.toLowerCase(), f.move]),
);
