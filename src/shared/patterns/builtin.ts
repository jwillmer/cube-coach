// Built-in pattern library: the beginner method's cases, a few "next level" direct-cross cases
// and some pretty patterns. Moves and goals live here; every text (name, description, step
// titles and explanations) lives in content/en.json under the pattern id.
// Each setup produces exactly its case from a solved cube; the steps use only the fixed
// algorithm set (solver/algs.ts), and every pattern is replayed by a test (builtin.test.ts).
import type { Goal, PieceId } from '../cube';
import { patternText } from '../content/content';
import type { Pattern, Stage } from './schema';

interface Def {
  id: string;
  stage: Stage;
  setup: string;
  goal: Goal;
  focus: PieceId[];
  steps: { moves: string; focus?: PieceId[] }[];
}

const U_EDGES: PieceId[] = ['UF', 'UR', 'UB', 'UL'];
const U_CORNERS: PieceId[] = ['UFR', 'URB', 'UBL', 'ULF'];
const CROSS: PieceId[] = ['DF', 'DR', 'DB', 'DL'];

/** A repeated trigger as one step per repetition, so the player can count along. */
const TRIGGER_TIMES = (n: number, focus?: PieceId[]) =>
  Array.from({ length: n }, () => ({ moves: "R U R' U'", ...(focus ? { focus } : {}) }));
const TWIST_TIMES = (n: number, focus?: PieceId[]) =>
  Array.from({ length: n }, () => ({ moves: "R' D' R D", ...(focus ? { focus } : {}) }));

const DEFS: Def[] = [
  // 1. cross (daisy)
  {
    id: 'beginner/cross-petal-side',
    stage: 'cross',
    setup: 'F2 R2 B2 L2 F',
    goal: 'daisy',
    focus: ['DF'],
    steps: [{ moves: "F'" }],
  },
  {
    id: 'beginner/cross-petal-bottom',
    stage: 'cross',
    setup: 'F2 R2 B2 L2 U F2 U',
    goal: 'daisy',
    focus: ['DR'],
    steps: [{ moves: "U'" }, { moves: 'F2' }],
  },
  {
    id: 'beginner/cross-daisy',
    stage: 'cross',
    setup: 'F2 U R2 U L2 U2 D L2',
    goal: 'cross',
    focus: CROSS,
    steps: [
      { moves: 'F2', focus: ['DF'] },
      { moves: 'U R2', focus: ['DR'] },
      { moves: 'B2', focus: ['DB'] },
      { moves: 'U L2', focus: ['DL'] },
    ],
  },
  {
    id: 'beginner/cross-edge-flipped',
    stage: 'cross',
    setup: "F' D R' D'",
    goal: 'cross',
    focus: ['DF'],
    steps: [{ moves: 'D R' }, { moves: "D' F" }],
  },
  // 2. first-layer corners
  {
    id: 'beginner/corner-right',
    stage: 'corners',
    setup: "U R U' R'",
    goal: 'first-layer',
    focus: ['DRF'],
    steps: [{ moves: "R U R' U'" }],
  },
  {
    id: 'beginner/corner-front',
    stage: 'corners',
    setup: "U R U' R' U R U' R' U R U' R' U R U' R' U R U' R'",
    goal: 'first-layer',
    focus: ['DRF'],
    steps: TRIGGER_TIMES(5),
  },
  {
    id: 'beginner/corner-up',
    stage: 'corners',
    setup: "U R U' R' U R U' R' U R U' R'",
    goal: 'first-layer',
    focus: ['DRF'],
    steps: TRIGGER_TIMES(3),
  },
  {
    id: 'beginner/corner-stuck',
    stage: 'corners',
    setup: "U F U' F' U R U' R' U2 F U' F'",
    goal: 'first-layer',
    focus: ['DRF', 'DFL'],
    steps: [
      { moves: "F U F' U'", focus: ['DRF'] },
      { moves: "U'", focus: ['DRF'] },
      { moves: "R U R' U'", focus: ['DRF'] },
      { moves: "F U F' U'", focus: ['DFL'] },
    ],
  },
  // 3. middle layer
  {
    id: 'beginner/middle-right',
    stage: 'middle',
    setup: "F' U' F U R U R'",
    goal: 'two-layers',
    focus: ['FR'],
    steps: [{ moves: "U'" }, { moves: "U R U' R'" }, { moves: "U' F' U F" }],
  },
  {
    id: 'beginner/middle-left',
    stage: 'middle',
    setup: "F U F' U' L' U' L U'",
    goal: 'two-layers',
    focus: ['FL'],
    steps: [{ moves: 'U2' }, { moves: "U' L' U L" }, { moves: "U F U' F'" }],
  },
  {
    id: 'beginner/middle-stuck',
    stage: 'middle',
    setup: "U R U' R' U' F' U F U' R U' R' U' F' U F",
    goal: 'two-layers',
    focus: ['FR'],
    steps: [{ moves: "U R U' R' U' F' U F" }, { moves: 'U2' }, { moves: "U R U' R' U' F' U F" }],
  },
  {
    id: 'beginner/middle-wrong-slot',
    stage: 'middle',
    setup: "F' U' F U R U R' U2 L' U' L U F U F' U'",
    goal: 'two-layers',
    focus: ['FR', 'FL'],
    steps: [
      { moves: "U F U' F' U' L' U L", focus: ['FR', 'FL'] },
      { moves: 'U', focus: ['FR'] },
      { moves: "U R U' R' U' F' U F", focus: ['FR'] },
    ],
  },
  // 4. last-layer cross
  {
    id: 'beginner/ll-cross-line',
    stage: 'll-cross',
    setup: "F U R U' R' F'",
    goal: 'll-cross',
    focus: U_EDGES,
    steps: [{ moves: "F R U R' U' F'" }],
  },
  {
    id: 'beginner/ll-cross-l',
    stage: 'll-cross',
    setup: "F U R U' R' U R U' R' F'",
    goal: 'll-cross',
    focus: U_EDGES,
    steps: [{ moves: "F R U R' U' F'" }, { moves: "F R U R' U' F'" }],
  },
  {
    id: 'beginner/ll-cross-dot',
    stage: 'll-cross',
    setup: "F U R U' R' U R U' R' F' U2 F U R U' R' F'",
    goal: 'll-cross',
    focus: U_EDGES,
    steps: [{ moves: "F R U R' U' F'" }, { moves: 'U2' }, { moves: "F R U R' U' F'" }, { moves: "F R U R' U' F'" }],
  },
  // 5. last-layer edges
  {
    id: 'beginner/ll-edges-adjacent',
    stage: 'll-edges',
    setup: "U' R U2 R' U' R U' R'",
    goal: 'll-edges',
    focus: U_EDGES,
    steps: [{ moves: "R U R' U R U2 R' U" }],
  },
  {
    id: 'beginner/ll-edges-opposite',
    stage: 'll-edges',
    setup: "R U R' U R U2 R' U' R U R' U R U2 R' U2",
    goal: 'll-edges',
    focus: U_EDGES,
    steps: [{ moves: "U' R U R' U R U2 R'" }, { moves: "U'" }, { moves: "R U R' U R U2 R' U" }],
  },
  // 6. last-layer corner positions
  {
    id: 'beginner/ll-corners-one',
    stage: 'll-corners-position',
    setup: "L' U R U' L U R' U'",
    goal: 'll-corners-position',
    focus: U_CORNERS,
    steps: [{ moves: "U R U' L' U R' U' L" }],
  },
  {
    id: 'beginner/ll-corners-none',
    stage: 'll-corners-position',
    setup: "F' U B U' F U B' U' L' U R U' L U R' U'",
    goal: 'll-corners-position',
    focus: U_CORNERS,
    steps: [{ moves: "U R U' L' U R' U' L" }, { moves: "U B U' F' U B' U' F" }],
  },
  // 7. last-layer corner twist
  {
    id: 'beginner/ll-twist-two',
    stage: 'll-corners-twist',
    setup: "U D' R' D R D' R' D R D' R' D R D' R' D R U' D' R' D R D' R' D R",
    goal: 'solved',
    focus: U_CORNERS,
    steps: [
      ...TWIST_TIMES(2, ['UFR']),
      { moves: 'U' },
      ...TWIST_TIMES(4),
      { moves: "U'" },
    ],
  },
  {
    id: 'beginner/ll-twist-three',
    stage: 'll-corners-twist',
    setup: "U2 D' R' D R D' R' D R U' D' R' D R D' R' D R U' D' R' D R D' R' D R",
    goal: 'solved',
    focus: U_CORNERS,
    steps: [
      ...TWIST_TIMES(2),
      { moves: 'U' },
      ...TWIST_TIMES(2),
      { moves: 'U' },
      ...TWIST_TIMES(2),
      { moves: 'U2' },
    ],
  },
  // Next level: direct cross
  {
    id: 'next/cross-edge-top',
    stage: 'next',
    setup: 'F2 U',
    goal: 'cross',
    focus: ['DF'],
    steps: [{ moves: "U'" }, { moves: 'F2' }],
  },
  // Pretty patterns: start at the pattern, the steps undo it.
  {
    id: 'fun/checkerboard',
    stage: 'fun',
    setup: 'M2 E2 S2',
    goal: 'solved',
    focus: [],
    steps: [{ moves: 'S2' }, { moves: 'E2' }, { moves: 'M2' }],
  },
  {
    id: 'fun/cube-in-cube',
    stage: 'fun',
    setup: "F L F U' R U F2 L2 U' L' B D' B' L2 U",
    goal: 'solved',
    focus: [],
    steps: [{ moves: "U' L2 B D B'" }, { moves: "L U L2 F2 U'" }, { moves: "R' U F' L' F'" }],
  },
  {
    id: 'fun/superflip',
    stage: 'fun',
    setup: "U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2",
    goal: 'solved',
    focus: [],
    steps: [
      { moves: "F2 U2 B2 L' R" },
      { moves: "F' R2 D U R'" },
      { moves: "B2 L' U2 R' B2" },
      { moves: "R' B' F' R2 U'" },
    ],
  },
];

function build(d: Def): Pattern {
  const text = patternText(d.id);
  if (text.steps.length !== d.steps.length) {
    throw new Error(`Pattern ${d.id}: ${d.steps.length} steps but ${text.steps.length} step texts.`);
  }
  return {
    id: d.id,
    source: 'builtin',
    stage: d.stage,
    name: text.name,
    description: text.description,
    setup: d.setup,
    goal: d.goal,
    focus: d.focus,
    steps: d.steps.map((s, i) => ({
      title: text.steps[i]!.title,
      moves: s.moves,
      explain: text.steps[i]!.explain,
      ...(s.focus ? { focus: s.focus } : {}),
    })),
  };
}

export const BUILTIN_PATTERNS: Pattern[] = DEFS.map(build);
