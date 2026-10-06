import { describe, expect, it } from "vitest";
import { type Face, SOLVED, applyMoves } from "@shared/cube";
import { solveLooseFaces } from "./cubeSearch";

const NEON: Record<Face, string> = {
  U: "purple",
  R: "yellow",
  F: "orange",
  D: "green",
  L: "blue",
  B: "pink",
};
const ORDER: Face[] = ["U", "R", "F", "D", "L", "B"];
const SCRAMBLE = "R U2 F' L D2 B R' U' F2 D L2 U R2 B' D'";

/** Turn a 3×3 grid k quarter turns clockwise. */
const turn = (g: string[][], k: number): string[][] => {
  let out = g;
  for (let i = 0; i < k; i++)
    out = [0, 1, 2].map((r) => [0, 1, 2].map((c) => out[2 - c]![r]!));
  return out;
};

/** The six faces as an AI would send them from photos: shuffled, each turned some way. */
function photoFaces(
  f: string,
  order = [3, 0, 5, 1, 4, 2],
  turns = [1, 3, 2, 0, 1, 2],
): string[][][] {
  const faces = ORDER.map((_, k) =>
    [0, 1, 2].map((r) =>
      [0, 1, 2].map((c) => NEON[f[k * 9 + r * 3 + c] as Face]),
    ),
  );
  return order.map((k, i) => turn(faces[k]!, turns[i]!));
}

describe("solveLooseFaces (photos: any order, any rotation)", () => {
  const f = applyMoves(SOLVED, SCRAMBLE);

  it("finds the cube from shuffled, turned faces", () => {
    const t = Date.now();
    const got = solveLooseFaces(photoFaces(f), {
      bottom: "green",
      front: "orange",
    });
    expect(got.facelets).toBe(f);
    expect(got.names).toEqual(NEON);
    expect(got.filled).toEqual([]);
    expect(Date.now() - t).toBeLessThan(3000);
  });

  it("without a front colour it is the same cube, maybe turned around the vertical axis", () => {
    const got = solveLooseFaces(photoFaces(f), { bottom: "green" });
    expect(got.names.D).toBe("green");
    expect(got.names.U).toBe("purple");
    const colours = (x: string, names: Record<Face, string>) =>
      [...x].map((l) => names[l as Face]).join(",");
    const asY = [0, 1, 2, 3].map((k) =>
      colours(applyMoves(f, Array(k).fill("y")), NEON),
    );
    expect(asY).toContain(colours(got.facelets, got.names));
  });

  it("fills in stickers the photos did not show", () => {
    const faces = photoFaces(f);
    const hidden: [number, number, number][] = [
      [0, 0, 0],
      [1, 2, 2],
      [2, 0, 1],
      [3, 1, 0],
      [4, 2, 1],
      [5, 0, 2],
    ];
    for (const [n, r, c] of hidden) faces[n]![r]![c] = "?";
    const got = solveLooseFaces(faces, { bottom: "green", front: "orange" });
    expect(got.facelets).toBe(f);
    expect(got.filled).toHaveLength(6);
    expect(got.filled[0]).toMatch(
      /^face \d \(\w+ centre\) row \d, column \d = \w+$/,
    );
  });

  it("names the misread sticker in the faces as sent", () => {
    const faces = photoFaces(SOLVED);
    // Two stickers of different pieces swapped: counts still fit.
    faces[0]![0]![0] = "purple"; // face 1 is green (D)
    faces[1]![0]![0] = "green"; // face 2 is purple (U)
    expect(() => solveLooseFaces(faces, { bottom: "green" })).toThrow(
      /Almost: .*face 1 \(green centre\) row 1, column 1 \(purple\)/,
    );
  });

  it("explains counts and impossible input", () => {
    const faces = photoFaces(SOLVED);
    faces[0]![0]![0] = "purple";
    expect(() => solveLooseFaces(faces, { bottom: "green" })).toThrow(
      /I count purple 10/,
    );
    expect(() =>
      solveLooseFaces(faces.slice(0, 5), { bottom: "green" }),
    ).toThrow(/exactly six faces/);
    const oneMirrored = photoFaces(f);
    oneMirrored[2] = oneMirrored[2]!.map((row) => [...row].reverse());
    expect(() => solveLooseFaces(oneMirrored, { bottom: "green" })).toThrow(
      /not mirrored|Almost/,
    );
  });
});
