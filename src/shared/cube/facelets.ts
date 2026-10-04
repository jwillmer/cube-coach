/**
 * A cube as 54 characters in Kociemba URFDLB order (U1..U9, R1..R9, F1..F9, D1..D9, L1..L9,
 * B1..B9). Each character is one of U R F D L B and means "the colour of that face when solved"
 * — never an actual colour, so the user's colour scheme stays a pure view concern.
 */
export type Facelets = string;

export const SOLVED: Facelets = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB';

/** Facelet index of each face's centre sticker. */
export const CENTER_INDEX = { U: 4, R: 13, F: 22, D: 31, L: 40, B: 49 } as const;

export function isFaceletString(f: string): f is Facelets {
  return /^[URFDLB]{54}$/.test(f);
}
