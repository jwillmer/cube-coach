// The user's real cube, described as six 3×3 grids of colour NAMES (as the AI reads them from a
// photo or the user's words), turned into facelets — with problems explained in the user's own
// colour words and with the face/row/column to re-check. Also: a sensible hex colour per name.
import {
  CORNERS,
  EDGES,
  type Face,
  type Facelets,
  type PieceId,
  pieceStickers,
  validate,
} from '@shared/cube';

export const FACE_ORDER: readonly Face[] = ['U', 'R', 'F', 'D', 'L', 'B'];

export const FACE_WORD: Record<Face, string> = { U: 'top', D: 'bottom', F: 'front', B: 'back', L: 'left', R: 'right' };
export const OPPOSITE: Record<Face, Face> = { U: 'D', D: 'U', F: 'B', B: 'F', L: 'R', R: 'L' };

export type FaceGrids = Record<Face, string[][]>;

/** How each grid is read. Same layout as the facelet net (Kociemba URFDLB). */
export const HOLDING_TEXT = `Hold the cube with the start colour (first layer) at the bottom (D) and one side facing you (F). Each face is 3 rows top-to-bottom, each row 3 colours left-to-right, as you look at that face:
- F (front), R (right), B (back), L (left): turn the whole cube so that face looks at you, the top (U) stays on top. (R: turn the cube to the left; B: turn it half around; L: turn it to the right.)
- U (top): tip the cube towards you so you look at the top; the row that touches the front is the BOTTOM row.
- D (bottom): tip the cube up so you look at the bottom; the row that touches the front is the TOP row.
The middle sticker (row 2, column 2) of each face is its centre and fixes that face's colour.
Example, a solved cube: U = [["yellow","yellow","yellow"],["yellow","yellow","yellow"],["yellow","yellow","yellow"]], F = all green, … After the move F, U's bottom row shows the left face's colour (red on a standard cube).`;

export class CubeInputError extends Error {}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** "front face (F), row 2, column 3" for a facelet index. */
export function where(i: number): string {
  const face = FACE_ORDER[Math.floor(i / 9)]!;
  const p = i % 9;
  return `${FACE_WORD[face]} face (${face}) row ${Math.floor(p / 3) + 1}, column ${(p % 3) + 1}`;
}

/** "top-front edge" / "bottom-right-front corner" for a piece slot. */
function slotWord(slot: PieceId): string {
  const words = slot.split('').map((f) => FACE_WORD[f as Face]);
  return `${words.join('-')} ${slot.length === 2 ? 'edge' : 'corner'}`;
}

export interface ParsedCube {
  facelets: Facelets;
  /** Colour name per face, as the user wrote it (centre sticker). */
  names: Record<Face, string>;
}

/**
 * Turn six grids of colour names into facelets. Throws CubeInputError with a friendly message
 * (in the user's colour words) if the grids are malformed or are not a cube turning can make.
 */
export function parseCubeGrids(faces: Partial<Record<string, unknown>>): ParsedCube {
  // Shape first.
  const grids = {} as FaceGrids;
  for (const face of FACE_ORDER) {
    const g = faces[face];
    const bad = () =>
      new CubeInputError(
        `The ${FACE_WORD[face]} face (${face}) must be 3 rows of 3 colour names, e.g. [["green","green","red"],["blue","green","green"],["green","white","green"]].`,
      );
    if (!Array.isArray(g) || g.length !== 3) throw bad();
    grids[face] = g.map((row) => {
      if (!Array.isArray(row) || row.length !== 3 || !row.every((c) => typeof c === 'string' && c.trim())) throw bad();
      return row as string[];
    });
  }

  // The centres define which colour belongs to which face.
  const names = {} as Record<Face, string>;
  const faceOf = new Map<string, Face>();
  for (const face of FACE_ORDER) {
    const name = grids[face][1]![1]!.trim();
    const key = norm(name);
    const other = faceOf.get(key);
    if (other) {
      throw new CubeInputError(
        `Two centres are both "${name}": the ${FACE_WORD[other]} face (${other}) and the ${FACE_WORD[face]} face (${face}). Every centre has its own colour — re-check the middle sticker (row 2, column 2) of those faces.`,
      );
    }
    faceOf.set(key, face);
    names[face] = name;
  }
  const list = FACE_ORDER.map((f) => names[f]).join(', ');

  // Every sticker must be one of the six centre colours.
  let f = '';
  for (const face of FACE_ORDER) {
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const name = grids[face][r]![c]!;
        const letter = faceOf.get(norm(name));
        if (!letter) {
          throw new CubeInputError(
            `"${name.trim()}" on the ${where(FACE_ORDER.indexOf(face) * 9 + r * 3 + c)} is not one of the six centre colours (${list}). Use exactly the centre colour names (or re-check that sticker).`,
          );
        }
        f += letter;
      }
    }
  }

  const problem = describeProblem(f, names);
  if (problem) throw new CubeInputError(problem);
  return { facelets: f, names };
}

/** A plain explanation of why `f` is not a real cube, in the user's colour names; null if it is. */
export function describeProblem(f: Facelets, names: Record<Face, string>, loc: (i: number) => string = where): string | null {
  const v = validate(f);
  if (v.ok) return null;
  const n = (letter: string) => names[letter as Face];
  const sortKey = (letters: string) => letters.split('').sort().join('');
  /** Colour names of a piece, in its home order (e.g. UF → "purple–orange"). */
  const pieceName = (letters: string) =>
    ([...EDGES, ...CORNERS] as string[]).find((id) => sortKey(id) === sortKey(letters)) ?? letters;
  const named = (letters: string) => pieceName(letters).split('').map(n).join('–');
  const stickers = (slot: PieceId) => pieceStickers(slot).map(loc).join(' and ');

  switch (v.code) {
    case 'colour-count': {
      const counts = FACE_ORDER.map((face) => ({ face, k: f.split('').filter((c) => c === face).length })).sort((a, b) => b.k - a.k);
      const off = counts.filter((c) => c.k !== 9).map((c) => `${n(c.face)} ${c.k}`);
      return `Each colour must appear 9 times, but I count ${off.join(', ')}. A sticker was probably read as the wrong colour — re-check the ${counts
        .filter((c) => c.k > 9)
        .map((c) => n(c.face))
        .join('/')} stickers (one of them is really ${counts
        .filter((c) => c.k < 9)
        .map((c) => n(c.face))
        .join(' or ')}).`;
    }
    case 'missing-piece': {
      for (const [kind, slots] of [
        ['edge', EDGES],
        ['corner', CORNERS],
      ] as const) {
        const seenBy = new Map<string, PieceId[]>();
        for (const slot of slots) {
          const seen = pieceStickers(slot).map((i) => f[i]!).join('');
          const letters = seen.split('');
          const impossible = letters.some((a, i) => letters.some((b, j) => i < j && (a === b || OPPOSITE[a as Face] === b)));
          if (impossible) {
            return `The ${slotWord(slot)} shows ${seen.split('').map(n).join('–')}, but no ${kind} has those colours together. Re-check the ${stickers(slot)}.`;
          }
          const key = seen.split('').sort().join('');
          seenBy.set(key, [...(seenBy.get(key) ?? []), slot]);
        }
        for (const [key, at] of seenBy) {
          if (at.length > 1) {
            const missing = (slots as readonly PieceId[]).filter((s) => !seenBy.has(s.split('').sort().join('')));
            return `The ${named(key)} ${kind} appears ${at.length} times: at the ${at.map(slotWord).join(' and at the ')}${
              missing.length === 1
                ? `, and the ${named(missing[0]!)} ${kind} is missing`
                : missing.length
                  ? `, and the ${missing.map(named).join(' and ')} ${kind}s are missing`
                  : ''
            }. Re-check the ${at.map(stickers).join('; and the ')}.`;
          }
        }
        if (kind === 'corner') {
          // Right colours, mirrored order: two stickers of one corner were swapped.
          for (const slot of slots) {
            const seen = pieceStickers(slot).map((i) => f[i]!).join('');
            const home = (CORNERS as readonly string[]).find((c) => c.split('').sort().join('') === seen.split('').sort().join(''))!;
            const rotations = [0, 1, 2].map((t) => home.slice(3 - t) + home.slice(0, 3 - t));
            if (!rotations.includes(seen)) {
              return `The ${slotWord(slot)} shows ${seen.split('').map(n).join('–')} in an order no real corner has (a mirror image): two of its stickers were probably read the wrong way round. Re-check the ${stickers(slot)}.`;
            }
          }
        }
      }
      return 'One piece appears twice or has impossible colours. Re-check the stickers.';
    }
    case 'edge-flip':
      return 'One edge is flipped: its two colours are the wrong way round. Turning cannot do that, so probably two stickers of one edge were read swapped — re-check both stickers of each edge (the middle sticker of each row/column on the border of a face).';
    case 'corner-twist':
      return 'One corner is twisted: its three colours are rotated the wrong way. Turning cannot do that, so probably a corner sticker was read on the wrong side — re-check the three stickers of each corner.';
    case 'parity':
      return 'Two pieces are swapped in a way turning cannot do. Probably two stickers were read in the wrong place (e.g. two edges or two corners mixed up) — re-check the faces against the cube, especially the rows that touch another face.';
    case 'centers':
      return 'The centres are not where they should be.';
  }
}

/** Short unique labels for the six colour names (shortest common prefix length, at least 2). */
function labels(names: Record<Face, string>): Record<Face, string> {
  const vals = FACE_ORDER.map((f) => names[f].trim());
  const max = Math.max(...vals.map((v) => v.length));
  for (let k = 2; k <= max; k++) {
    const cut = vals.map((v) => v.slice(0, k).toLowerCase());
    if (new Set(cut).size === 6) {
      return Object.fromEntries(FACE_ORDER.map((f, i) => [f, vals[i]!.slice(0, k).padEnd(k)])) as Record<Face, string>;
    }
  }
  return Object.fromEntries(FACE_ORDER.map((f, i) => [f, vals[i]!.padEnd(max)])) as Record<Face, string>;
}

/** Net in the user's colour names (short labels + legend), laid out like the faces are read. */
export function namedNet(f: Facelets, names: Record<Face, string>): string {
  const lab = labels(names);
  const w = lab.U.length;
  const face = (k: number) => f.slice(k * 9, k * 9 + 9);
  const [U, R, F, D, L, B] = [0, 1, 2, 3, 4, 5].map(face) as [string, string, string, string, string, string];
  const row = (s: string, r: number) =>
    s
      .slice(r * 3, r * 3 + 3)
      .split('')
      .map((c) => lab[c as Face])
      .join(' ');
  const pad = ' '.repeat(3 * w + 2 + 3);
  const lines: string[] = [];
  for (let r = 0; r < 3; r++) lines.push(`${pad}${row(U, r)}`);
  for (let r = 0; r < 3; r++) lines.push(`${row(L, r)}   ${row(F, r)}   ${row(R, r)}   ${row(B, r)}`);
  for (let r = 0; r < 3; r++) lines.push(`${pad}${row(D, r)}`);
  const legend = FACE_ORDER.map((k) => `${lab[k].trim()} = ${names[k]}`).join(', ');
  return `${lines.join('\n')}\n(${legend}. Layout: U on top, then L F R B, D below.)`;
}

// ---------- default hex colours for colour names ----------

const BASE: Record<string, string> = {
  white: '#f4f5f7',
  yellow: '#ffd23f',
  green: '#16a35a',
  blue: '#1f5fd1',
  red: '#d42d3c',
  orange: '#ff7a1a',
  purple: '#9b5de5',
  pink: '#ff5fa2',
  lime: '#a3e635',
  cyan: '#22d3ee',
  magenta: '#e83fd2',
  turquoise: '#2ec4b6',
  'light blue': '#7cc6fe',
  'dark blue': '#1d3a8a',
  'dark green': '#0b6b3a',
  brown: '#8b5a2b',
  grey: '#9ca3af',
  black: '#222226',
  gold: '#d4af37',
  silver: '#c0c4cc',
};

/** Neon stickers (as on the page's neon preset). */
const NEON: Record<string, string> = {
  green: '#39e75f',
  purple: '#a259ff',
  orange: '#ff8c1a',
  pink: '#ff4fb8',
  yellow: '#ffe14d',
  blue: '#2fa8ff',
  lime: '#b6ff3b',
  cyan: '#3df5ff',
  magenta: '#ff3fd8',
  red: '#ff3b4f',
};

/** Other words for the colours (German, Swedish, variants). */
const ALIASES: Record<string, string> = {
  weiß: 'white', weiss: 'white', vit: 'white',
  gelb: 'yellow', gul: 'yellow',
  grün: 'green', gruen: 'green', grön: 'green',
  blau: 'blue', blå: 'blue',
  rot: 'red', röd: 'red',
  violet: 'purple', violett: 'purple', lila: 'purple', lilac: 'purple',
  rosa: 'pink',
  türkis: 'turquoise', turkos: 'turquoise', teal: 'turquoise',
  hellblau: 'light blue', ljusblå: 'light blue', 'sky blue': 'light blue',
  dunkelblau: 'dark blue', mörkblå: 'dark blue', navy: 'dark blue',
  dunkelgrün: 'dark green', mörkgrön: 'dark green',
  braun: 'brown', brun: 'brown',
  gray: 'grey', grau: 'grey', grå: 'grey',
  schwarz: 'black', svart: 'black',
  guld: 'gold', silber: 'silver', silver: 'silver',
};

const SPARE = ['#00b3a4', '#ff6f61', '#6b5bff', '#c6ff00', '#ff9ec7', '#8d6e63'];

function canonical(name: string): { key: string | undefined; neon: boolean } {
  let n = norm(name);
  const neon = /\b(neon|fluo|fluorescent)\b/.test(n);
  n = n.replace(/\b(neon|fluo|fluorescent)\b/g, '').trim();
  const key = ALIASES[n] ?? n;
  return { key: key in BASE ? key : undefined, neon };
}

/** A black-body neon cube: a neon word in a name, or no white but purple/pink/lime/cyan/magenta. */
export function looksNeon(names: string[]): boolean {
  const keys = names.map(canonical);
  if (keys.some((k) => k.neon)) return true;
  return !keys.some((k) => k.key === 'white') && keys.some((k) => ['purple', 'pink', 'lime', 'cyan', 'magenta'].includes(k.key ?? ''));
}

/**
 * Hex colour per face: the given hex, else (neon cube) the neon colour, else the colour the page
 * already uses for that name, else a default for the name, else a spare colour. All distinct.
 * `guessed` lists the names that got a spare colour.
 */
export function coloursFor(
  names: Record<Face, string>,
  opts: { given?: Record<string, string>; page?: { names: Partial<Record<Face, string>>; colours?: Partial<Record<Face, string>> } },
): { colours: Record<Face, string>; neon: boolean; guessed: string[] } {
  const neon = looksNeon(FACE_ORDER.map((f) => names[f]));
  const given = new Map(Object.entries(opts.given ?? {}).map(([k, v]) => [norm(k), v.toLowerCase()]));
  const pageHex = new Map<string, string>();
  for (const face of FACE_ORDER) {
    const n = opts.page?.names[face];
    const h = opts.page?.colours?.[face];
    if (n && h) pageHex.set(norm(n), h.toLowerCase());
  }
  const used = new Set<string>();
  const colours = {} as Record<Face, string>;
  const guessed: string[] = [];
  let spare = 0;
  const take = (h: string | undefined) => (h && !used.has(h) ? h : undefined);
  for (const face of FACE_ORDER) {
    const name = names[face];
    const { key } = canonical(name);
    let hex =
      take(given.get(norm(name))) ??
      (neon && key ? take(NEON[key]) : undefined) ??
      take(pageHex.get(norm(name))) ??
      (key ? take(BASE[key]) : undefined);
    if (!hex) {
      while (used.has(SPARE[spare % SPARE.length]!) && spare < 50) spare++;
      hex = SPARE[spare++ % SPARE.length]!;
      guessed.push(name);
    }
    used.add(hex);
    colours[face] = hex;
  }
  return { colours, neon, guessed };
}
