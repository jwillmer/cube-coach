// Seeded random face-turn scrambles for fast, repeatable tests (no cubing.js search).
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FACES = ['U', 'D', 'R', 'L', 'F', 'B'];
const SUFFIX = ['', '2', "'"];

export function randomMoves(rand: () => number, length = 25): string {
  const out: string[] = [];
  let last = -1;
  while (out.length < length) {
    const f = Math.floor(rand() * 6);
    if (f === last) continue;
    last = f;
    out.push(FACES[f]! + SUFFIX[Math.floor(rand() * 3)]!);
  }
  return out.join(' ');
}
