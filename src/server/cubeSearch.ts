// The user's cube from photos: six faces read straight on, in any order and any rotation, with
// "?" for stickers the photos don't show. Reading a face's rotation off an angled photo is what
// AIs get wrong, so we don't ask for it: we try every way the six faces can sit on a cube (which
// colour is opposite which, and each face's quarter turn) and keep the ones that give a real cube.
// Unknown stickers are filled in when only one real cube fits.
import {
  CORNERS,
  EDGES,
  type Face,
  type Facelets,
  type PieceId,
  pieceStickers,
  validate,
} from "@shared/cube";
import { CubeInputError, describeProblem } from "./cubeInput";

const POS: readonly Face[] = ["U", "R", "F", "D", "L", "B"];
const UNKNOWN = new Set(["?", "unknown", "hidden", ""]);
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/** Index (0..8) in the grid as sent of position p after turning the grid k quarter turns clockwise. */
function source(p: number, k: number): number {
  let r = Math.floor(p / 3);
  let c = p % 3;
  for (let i = 0; i < k; i++) [r, c] = [2 - c, r];
  return r * 3 + c;
}

const SLOTS: readonly PieceId[] = [...EDGES, ...CORNERS];
const SLOT_STICKERS = SLOTS.map((s) => pieceStickers(s));
/** Every way a real piece can sit in a slot: its colours (face letters) in the slot's sticker order. */
const LOOKS: readonly (readonly { piece: number; seen: string }[])[] =
  SLOTS.map((slot) => {
    const pool = slot.length === 2 ? EDGES : CORNERS;
    const offset = slot.length === 2 ? 0 : EDGES.length;
    return pool.flatMap((id, k) =>
      id
        .split("")
        .map((_, t) => ({
          piece: offset + k,
          seen: id.slice(id.length - t) + id.slice(0, id.length - t),
        })),
    );
  });

export interface LooseCube {
  facelets: Facelets;
  names: Record<Face, string>;
  /** Stickers that were "?" and got filled in, in the AI's words. */
  filled: string[];
}

/**
 * Six faces (any order, any rotation, "?" = unknown) → the cube with `bottom` on D (and `front`
 * on F, if given). Throws CubeInputError with what to re-check, in the AI's own face numbering.
 */
export function solveLooseFaces(
  faces: unknown,
  opts: { bottom: string; front?: string },
): LooseCube {
  if (!Array.isArray(faces) || faces.length !== 6) {
    throw new CubeInputError(
      'Send exactly six faces, one 3×3 grid of colour names per side of the cube (use "?" for stickers you cannot see).',
    );
  }
  const grids = faces.map((g, n) => {
    if (
      !Array.isArray(g) ||
      g.length !== 3 ||
      !g.every(
        (row) =>
          Array.isArray(row) &&
          row.length === 3 &&
          row.every((c) => typeof c === "string"),
      )
    ) {
      throw new CubeInputError(
        `Face ${n + 1} must be 3 rows of 3 colour names, e.g. [["green","?","red"],["blue","green","green"],["green","pink","green"]].`,
      );
    }
    return (g as string[][]).flat();
  });

  // Centres name the six colours.
  const names = grids.map((g, n) => {
    const c = g[4]!.trim();
    if (UNKNOWN.has(norm(c)))
      throw new CubeInputError(
        `The centre (row 2, column 2) of face ${n + 1} is needed: every centre must have its colour.`,
      );
    return c;
  });
  const colourOf = new Map<string, number>();
  names.forEach((c, n) => {
    const other = colourOf.get(norm(c));
    if (other !== undefined)
      throw new CubeInputError(
        `Faces ${other + 1} and ${n + 1} both have a "${c}" centre. Every centre has its own colour — re-check them, or a face was sent twice.`,
      );
    colourOf.set(norm(c), n);
  });
  const centreOf = (n: number) => `${names[n]} centre`;
  const at = (n: number, i: number) =>
    `face ${n + 1} (${centreOf(n)}) row ${Math.floor(i / 3) + 1}, column ${(i % 3) + 1}`;

  // Stickers as colour numbers (-1 = unknown).
  const cells = grids.map((g, n) =>
    g.map((name, i) => {
      if (UNKNOWN.has(norm(name))) return -1;
      const k = colourOf.get(norm(name));
      if (k === undefined)
        throw new CubeInputError(
          `"${name.trim()}" on ${at(n, i)} is not one of the six centre colours (${names.join(", ")}). Use exactly the centre colour names, or "?" if you cannot see it.`,
        );
      return k;
    }),
  );
  const counts = names.map(
    (_, k) => cells.flat().filter((c) => c === k).length,
  );
  const unknown = cells.flat().filter((c) => c < 0).length;
  const over = counts.map((n, k) => ({ n, k })).filter((x) => x.n > 9);
  if (over.length) {
    throw new CubeInputError(
      `Each colour appears 9 times on a cube, but I count ${over.map((x) => `${names[x.k]} ${x.n}`).join(", ")}. Re-check those stickers (or send "?" where unsure).`,
    );
  }
  if (unknown > 24)
    throw new CubeInputError(
      `${unknown} stickers are unknown — that is too little to go on. Two photos from opposite corners show all six faces.`,
    );

  const pick = (want: string | undefined, what: string) => {
    if (want === undefined) return undefined;
    const k = colourOf.get(norm(want));
    if (k === undefined)
      throw new CubeInputError(
        `The ${what} colour "${want}" is none of the six centres (${names.join(", ")}).`,
      );
    return k;
  };
  const bottom = pick(opts.bottom, "bottom") ?? 0;
  const front = pick(opts.front, "front");
  if (front !== undefined && front === bottom)
    throw new CubeInputError("front and bottom must be different colours.");

  // Where each colour can sit: bottom on D, any other colour on U, then F (fixed or the first free
  // colour, so whole-cube turns are not counted twice) and the last three around in any order.
  const layouts: number[][] = []; // layouts[k][face position] = colour number
  for (let up = 0; up < 6; up++) {
    if (up === bottom) continue;
    const free = [0, 1, 2, 3, 4, 5].filter((k) => k !== bottom && k !== up);
    const fronts =
      front !== undefined ? (front === up ? [] : [front]) : [free[0]!];
    for (const f of fronts) {
      const rest = free.filter((k) => k !== f);
      for (const [r, b, l] of [
        [0, 1, 2],
        [0, 2, 1],
        [1, 0, 2],
        [1, 2, 0],
        [2, 0, 1],
        [2, 1, 0],
      ] as const) {
        layouts.push([up, rest[r]!, f, bottom, rest[l]!, rest[b]!]); // U R F D L B
      }
    }
  }

  const solutions = new Map<string, number[]>(); // facelets → sources
  /** Closest arrangement: fewest slots no real piece fits. */
  let best: { bad: number[]; src: number[] } | undefined;
  /** An arrangement where every piece is real but the cube is not (flip, twist, swap). */
  let nearMiss: { f: string; src: number[] } | undefined;
  const src = new Array<number>(54); // facelet → face n * 9 + index as sent
  let budget = 200_000; // fill-in steps, so a mostly unknown cube cannot hang the server

  for (const layout of layouts) {
    const faceOfColour = new Array<Face>(6);
    layout.forEach((k, p) => (faceOfColour[k] = POS[p]!));
    for (let turns = 0; turns < 4096; turns++) {
      const chars = new Array<string>(54);
      for (let p = 0; p < 6; p++) {
        const n = layout[p]!;
        const k = (turns >> (2 * p)) & 3;
        for (let i = 0; i < 9; i++) {
          const from = source(i, k);
          const c = cells[n]![from]!;
          chars[p * 9 + i] = c < 0 ? "?" : faceOfColour[c]!;
          src[p * 9 + i] = n * 9 + from;
        }
      }
      // Which slots cannot hold any real piece?
      const options: { piece: number; seen: string }[][] = [];
      const bad: number[] = [];
      for (let s = 0; s < SLOTS.length; s++) {
        const seen = SLOT_STICKERS[s]!.map((i) => chars[i]!);
        const fit = LOOKS[s]!.filter((l) =>
          seen.every((c, j) => c === "?" || c === l.seen[j]),
        );
        if (!fit.length) {
          bad.push(s);
          if (best && bad.length >= best.bad.length) break;
        }
        options.push(fit);
      }
      if (!best || bad.length < best.bad.length) best = { bad, src: [...src] };
      if (bad.length) continue;
      // Fill the unknown stickers (distinct pieces), then let validate judge the whole cube.
      const order = SLOTS.map((_, s) => s).sort(
        (a, b) => options[a]!.length - options[b]!.length,
      );
      const used = new Set<number>();
      const fill = chars.slice();
      const search = (d: number): void => {
        if (solutions.size > 1) return;
        if (--budget < 0)
          throw new CubeInputError(
            `${unknown} unknown stickers leave too many possibilities. Ask the user for a photo of the hidden sides.`,
          );
        if (d === order.length) {
          const f = fill.join("");
          if (validate(f).ok) {
            if (!solutions.has(f)) solutions.set(f, [...src]);
          } else if (!unknown) {
            nearMiss ??= { f, src: [...src] };
          }
          return;
        }
        const s = order[d]!;
        for (const o of options[s]!) {
          if (used.has(o.piece)) continue;
          used.add(o.piece);
          SLOT_STICKERS[s]!.forEach((i, j) => (fill[i] = o.seen[j]!));
          search(d + 1);
          used.delete(o.piece);
        }
      };
      search(0);
      if (solutions.size > 1) break;
    }
    if (solutions.size > 1) break;
  }

  const sent = (i: number, from: number[]) =>
    at(Math.floor(from[i]! / 9), from[i]! % 9);
  if (solutions.size === 1) {
    const [[f, from]] = [...solutions] as [[string, number[]]];
    const nameOf = {} as Record<Face, string>;
    for (const face of POS)
      nameOf[face] = names[Math.floor(from[POS.indexOf(face) * 9 + 4]! / 9)]!;
    const filled: string[] = [];
    for (let i = 0; i < 54; i++) {
      const n = Math.floor(from[i]! / 9);
      if (cells[n]![from[i]! % 9]! < 0)
        filled.push(`${sent(i, from)} = ${nameOf[f[i] as Face]}`);
    }
    return { facelets: f, names: nameOf, filled };
  }

  if (solutions.size > 1) {
    const [[a, from], [b]] = [...solutions] as [
      [string, number[]],
      [string, number[]],
    ];
    const diff = [...a].map((_, i) => i).filter((i) => a[i] !== b[i]);
    const unsure = diff.filter(
      (i) => cells[Math.floor(from[i]! / 9)]![from[i]! % 9]! < 0,
    );
    throw new CubeInputError(
      unsure.length
        ? `More than one real cube fits what you sent. Ask the user for these stickers: ${unsure.map((i) => sent(i, from)).join("; ")}.`
        : "More than one real cube fits what you sent (the faces can be turned in two ways). Ask the user for another photo or call set_cube with the faces in their exact orientation.",
    );
  }

  // Nothing fits: point at the stickers that break it in the closest arrangement.
  const b = best!;
  if (b.bad.length === 0) {
    const nameOf = {} as Record<Face, string>;
    const m = nearMiss;
    if (m)
      for (const face of POS)
        nameOf[face] =
          names[Math.floor(m.src[POS.indexOf(face) * 9 + 4]! / 9)]!;
    const problem = m
      ? describeProblem(m.f, nameOf, (i) => sent(i, m.src))
      : null;
    throw new CubeInputError(
      problem ??
        'The "?" stickers cannot be filled in so that the cube is a real one: probably a sticker you did send was misread. Re-check the faces, or ask the user for a clearer photo.',
    );
  }
  if (b.bad.length > 3) {
    throw new CubeInputError(
      "These six faces do not fit together as a cube, whichever way they are turned. Check that each face is read looking straight at it (not mirrored), rows top to bottom and each row left to right, and that no face was sent twice.",
    );
  }
  const pieceWords = b.bad.map((s) => {
    const stickers = SLOT_STICKERS[s]!.map((i) => {
      const n = Math.floor(b.src[i]! / 9);
      const k = cells[n]![b.src[i]! % 9]!;
      return `${sent(i, b.src)} (${k < 0 ? "?" : names[k]})`;
    });
    return stickers.join(" + ");
  });
  throw new CubeInputError(
    `Almost: the faces fit together except ${b.bad.length === 1 ? "one piece" : `${b.bad.length} pieces`} whose colours no real piece has. Probably a sticker was misread — re-check: ${pieceWords.join("; ")}. (If unsure, send "?" for it and I will work it out.)`,
  );
}
