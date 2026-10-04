// Beginner's layer-by-layer solver. First layer on D, last layer on U, face turns only (no cube
// rotations): "hold side X in front" is expressed by re-lettering the algorithm (heldWithFront).
// Every case decision is made by simulation (try the U alignments, check the result), so the
// solver needs no case tables. Structure loosely follows the stage-by-stage framework of
// danimall/rubik-learning-app (MIT, https://github.com/danimall/rubik-learning-app); the
// algorithm choices are the fixed Cube Coach set (algs.ts).
import {
  type CornerId,
  type EdgeId,
  type Facelets,
  type Goal,
  type PieceId,
  applyMoves,
  goalReached,
  locatePiece,
  pieceSolved,
  pieceStickers,
  validate,
} from '../cube';
import { coloursAt } from '../cube/pieces';
import type { Stage, Step } from '../patterns/schema';
import { type SolverTextKey, sideName, solverText } from '../content/content';
import {
  EDGE_LEFT,
  EDGE_RIGHT,
  LEFT_OF,
  LL_CORNERS_POSITION,
  LL_CORNERS_TWIST,
  LL_CROSS,
  LL_EDGES,
  RIGHT_OF,
  SIDES,
  type Side,
  TRIGGER,
  heldWithFront,
  uTurn,
} from './algs';
import { searchStickers } from './search';
import type { SolveOptions, StageSolution } from './types';

const CROSS_EDGES: EdgeId[] = ['DF', 'DR', 'DB', 'DL'];
const U_EDGE_FACELETS = (['UF', 'UR', 'UB', 'UL'] as const).map((e) => pieceStickers(e)[0]!);
const U_EDGES: EdgeId[] = ['UF', 'UR', 'UB', 'UL'];
const U_CORNERS: CornerId[] = ['UFR', 'URB', 'UBL', 'ULF'];

/** Each first-layer corner slot, the side you hold in front so the slot is front-right-down,
 *  and the top-layer position right above it. */
const CORNER_SLOTS: { slot: CornerId; front: Side; above: CornerId }[] = [
  { slot: 'DRF', front: 'F', above: 'UFR' },
  { slot: 'DFL', front: 'L', above: 'ULF' },
  { slot: 'DLB', front: 'B', above: 'UBL' },
  { slot: 'DBR', front: 'R', above: 'URB' },
];
/** Middle-layer slots and the side you hold in front so the slot is front-right. */
const EDGE_SLOTS: { slot: EdgeId; front: Side }[] = [
  { slot: 'FR', front: 'F' },
  { slot: 'FL', front: 'L' },
  { slot: 'BL', front: 'B' },
  { slot: 'BR', front: 'R' },
];
/** Top corners and the side you hold in front so the corner is front-right. */
const U_CORNER_FRONT: Partial<Record<CornerId, Side>> = { UFR: 'F', URB: 'R', UBL: 'B', ULF: 'L' };

const STAGE_GOAL: [Stage, Goal][] = [
  ['cross', 'cross'],
  ['corners', 'first-layer'],
  ['middle', 'two-layers'],
  ['ll-cross', 'll-cross'],
  ['ll-edges', 'll-edges'],
  ['ll-corners-position', 'll-corners-position'],
  ['ll-corners-twist', 'solved'],
];

const sides = (s: Side) => sideName(s);

/** Facelet index of the sticker of `piece` that shows `colour`. */
function stickerOf(f: Facelets, piece: PieceId, colour: string): number {
  const { position } = locatePiece(f, piece);
  const idx = pieceStickers(position);
  const k = coloursAt(f, position).indexOf(colour);
  return idx[k]!;
}

class Run {
  steps: Step[] = [];
  constructor(public f: Facelets) {}

  push(key: SolverTextKey, moves: string, focus: PieceId[], params: Record<string, string | number> = {}) {
    const m = moves.trim().replace(/\s+/g, ' ');
    if (!m) return;
    this.f = applyMoves(this.f, m);
    const text = solverText(key, params);
    this.steps.push({ title: text.title, moves: m, explain: text.explain, focus });
  }

  /** Smallest n (0..3) for which U^n makes `ok` true, or -1. */
  uFor(ok: (g: Facelets) => boolean): number {
    for (let n = 0; n < 4; n++) if (ok(n === 0 ? this.f : applyMoves(this.f, uTurn(n)))) return n;
    return -1;
  }
}

function fail(what: string): never {
  throw new Error(`Beginner solver got stuck (${what}). This is a bug.`);
}

// ---- stage 1: cross ----------------------------------------------------------------------

function isPetal(f: Facelets, e: EdgeId) {
  return U_EDGE_FACELETS.includes(stickerOf(f, e, 'D'));
}

function daisy(run: Run) {
  for (let guard = 0; guard < 4; guard++) {
    const petals = CROSS_EDGES.filter((e) => isPetal(run.f, e));
    const todo = CROSS_EDGES.filter((e) => !petals.includes(e));
    if (todo.length === 0) break;
    const keep = petals.map((e) => ({ at: stickerOf(run.f, e, 'D'), goal: U_EDGE_FACELETS }));
    let found: { edge: EdgeId; moves: string[] } | null = null;
    for (let depth = 1; depth <= 8 && !found; depth++) {
      for (const edge of todo) {
        const moves = searchStickers([{ at: stickerOf(run.f, edge, 'D'), goal: U_EDGE_FACELETS }, ...keep], depth, depth);
        if (moves) {
          found = { edge, moves };
          break;
        }
      }
    }
    if (!found) fail('daisy');
    run.push('daisy-up', found.moves.join(' '), [found.edge]);
  }
  // Bring each petal down: line it up with its side centre, then turn that side twice.
  for (let guard = 0; guard < 4 && !goalReached(run.f, 'cross'); guard++) {
    let best: { edge: EdgeId; n: number } | null = null;
    for (const edge of CROSS_EDGES) {
      if (pieceSolved(run.f, edge)) continue;
      const side = edge[1] as Side;
      const n = run.uFor((g) => coloursAt(g, `U${side}` as EdgeId) === `D${side}`);
      if (n >= 0 && (!best || n < best.n)) best = { edge, n };
    }
    if (!best) fail('daisy petals');
    const side = best.edge[1] as Side;
    run.push('daisy-down', `${uTurn(best.n)} ${side}2`, [best.edge], { side: sides(side), face: side });
  }
}

/** D turn (0..3 quarter turns) that lines up the most cross edges, and how many that is. */
function bestCrossAlignment(f: Facelets): { n: number; count: number } {
  let best = { n: 0, count: -1 };
  for (let n = 0; n < 4; n++) {
    const g = n === 0 ? f : applyMoves(f, dTurn(n));
    const count = CROSS_EDGES.filter((e) => pieceSolved(g, e)).length;
    if (count > best.count) best = { n, count };
  }
  return best;
}

function dTurn(n: number): string {
  return ['', 'D', 'D2', "D'"][((n % 4) + 4) % 4]!;
}

/** "Lift it up, turn the top, put it down" for a cross edge sitting the right way round
 *  (start colour down) in another bottom spot. Only its own two side turns touch the bottom,
 *  so the cross edges already in place stay put. */
function swapIntoPlace(f: Facelets, edge: EdgeId): { lift: string; turn: string; down: string } | null {
  const at = locatePiece(f, edge);
  if (at.position[0] !== 'D' || at.position === edge || !at.oriented) return null;
  const lift = `${at.position[1]}2`;
  const down = `${edge[1]}2`;
  const lifted = applyMoves(f, lift);
  for (let n = 1; n < 4; n++) {
    if (pieceSolved(applyMoves(lifted, `${uTurn(n)} ${down}`), edge)) return { lift, turn: uTurn(n), down };
  }
  return null;
}

/**
 * Place the missing cross edges one at a time, never leaving a placed one broken at the end of
 * a step (they may move out of the way during a step). Used for the direct cross and whenever
 * the cross is nearly done already, so a nearly-done cross is never torn down for a daisy.
 */
function fixCross(run: Run) {
  const align = bestCrossAlignment(run.f);
  if (align.count >= 2 && align.n > 0) {
    run.push('cross-align', dTurn(align.n), CROSS_EDGES.filter((e) => pieceSolved(applyMoves(run.f, dTurn(align.n)), e)), {
      move: dTurn(align.n),
    });
  }
  for (let guard = 0; guard < 4 && !goalReached(run.f, 'cross'); guard++) {
    const solved = CROSS_EDGES.filter((e) => pieceSolved(run.f, e));
    const todo = CROSS_EDGES.filter((e) => !solved.includes(e));
    const swap = todo.map((e) => ({ edge: e, plan: swapIntoPlace(run.f, e) })).find((x) => x.plan);
    if (swap?.plan) {
      const { lift, turn, down } = swap.plan;
      run.push('cross-fix-swapped', `${lift} ${turn} ${down}`, [swap.edge], {
        side: sides(swap.edge[1] as Side),
        lift,
        turn,
        down,
      });
      continue;
    }
    const keep = solved.map((e) => ({ at: stickerOf(run.f, e, 'D'), goal: [pieceStickers(e)[0]!] }));
    let found: { edge: EdgeId; moves: string[] } | null = null;
    for (let depth = 1; depth <= 9 && !found; depth++) {
      for (const edge of todo) {
        const target = { at: stickerOf(run.f, edge, 'D'), goal: [pieceStickers(edge)[0]!] };
        const moves = searchStickers([target, ...keep], depth, depth);
        if (moves) {
          found = { edge, moves };
          break;
        }
      }
    }
    if (!found) fail('direct cross');
    const at = locatePiece(run.f, found.edge);
    const key: SolverTextKey =
      at.position === found.edge ? 'cross-fix-flipped' : at.position[0] === 'D' ? 'cross-fix-moved' : 'cross-direct';
    run.push(key, found.moves.join(' '), [found.edge], { side: sides(found.edge[1] as Side) });
  }
}

// ---- stage 2: first-layer corners --------------------------------------------------------

function corners(run: Run) {
  for (let guard = 0; guard < 12 && !goalReached(run.f, 'first-layer'); guard++) {
    const todo = CORNER_SLOTS.filter((c) => !pieceSolved(run.f, c.slot));
    // Prefer a corner that is already in the top layer and needs the fewest top turns.
    let pick: { c: (typeof CORNER_SLOTS)[number]; n: number } | null = null;
    for (const c of todo) {
      const n = run.uFor((g) => locatePiece(g, c.slot).position === c.above);
      if (n >= 0 && (!pick || n < pick.n)) pick = { c, n };
    }
    if (!pick) {
      // Every missing corner is in the bottom layer.
      const c = todo[0]!;
      const at = locatePiece(run.f, c.slot).position;
      if (at !== c.slot) {
        const holder = CORNER_SLOTS.find((s) => s.slot === at)!;
        run.push('corner-lift', heldWithFront(TRIGGER, holder.front), [c.slot], {
          alg: heldWithFront(TRIGGER, holder.front),
        });
        continue;
      }
      pick = { c, n: 0 }; // twisted in its own slot: the trigger fixes it in place
    }
    const { c, n } = pick;
    run.push('corner-align', uTurn(n), [c.slot], {
      a: sides(c.front),
      b: sides(RIGHT_OF[c.front]),
    });
    const trigger = heldWithFront(TRIGGER, c.front);
    let times = 0;
    let g = run.f;
    while (!pieceSolved(g, c.slot) && times < 6) {
      g = applyMoves(g, trigger);
      times++;
    }
    if (!pieceSolved(g, c.slot)) fail('corner');
    // One step per trigger, so the player can count along ("Trigger 2 of 5").
    for (let k = 1; k <= times; k++) {
      run.push(times === 1 ? 'corner-insert-once' : 'corner-insert', trigger, [c.slot], {
        side: sides(c.front),
        alg: trigger,
        times,
        n: k,
      });
    }
  }
}

// ---- stage 3: middle-layer edges ---------------------------------------------------------

function middle(run: Run) {
  for (let guard = 0; guard < 12 && !goalReached(run.f, 'two-layers'); guard++) {
    // Middle-layer edges sitting in the top layer (no U colour on them).
    let pick: { edge: EdgeId; n: number; front: Side; right: boolean } | null = null;
    for (const { slot } of EDGE_SLOTS) {
      if (locatePiece(run.f, slot).position[0] !== 'U') continue;
      for (const front of SIDES) {
        if (!slot.includes(front)) continue;
        const top = slot.replace(front, '');
        const n = run.uFor((g) => coloursAt(g, `U${front}` as EdgeId) === `${top}${front}`);
        if (n >= 0 && (!pick || n < pick.n)) {
          pick = { edge: slot, n, front, right: RIGHT_OF[front] === top };
        }
      }
    }
    if (!pick) {
      // All remaining middle edges are stuck in the middle layer: push a top edge in to pop one out.
      const stuck = EDGE_SLOTS.find((s) => !pieceSolved(run.f, s.slot))!;
      const alg = heldWithFront(EDGE_RIGHT, stuck.front);
      const piece = EDGE_SLOTS.map((s) => s.slot).find((e) => locatePiece(run.f, e).position === stuck.slot)!;
      run.push('edge-pop', alg, [piece], { side: sides(stuck.front), alg });
      continue;
    }
    const { edge, n, front, right } = pick;
    run.push('edge-align', uTurn(n), [edge], { side: sides(front) });
    const alg = heldWithFront(right ? EDGE_RIGHT : EDGE_LEFT, front);
    run.push(right ? 'edge-right' : 'edge-left', alg, [edge], {
      side: sides(front),
      other: sides(right ? RIGHT_OF[front] : LEFT_OF[front]),
      alg,
    });
  }
}

// ---- stage 4: last-layer cross -----------------------------------------------------------

const upEdge = (g: Facelets, e: EdgeId) => coloursAt(g, e)[0] === 'U';

function llCross(run: Run) {
  for (let guard = 0; guard < 4 && !goalReached(run.f, 'll-cross'); guard++) {
    const count = U_EDGES.filter((e) => upEdge(run.f, e)).length;
    if (count === 0) {
      run.push('llcross-dot', LL_CROSS, U_EDGES, { alg: LL_CROSS });
      continue;
    }
    const line = run.uFor((g) => upEdge(g, 'UL') && upEdge(g, 'UR'));
    if (line >= 0) {
      run.push('llcross-align-line', uTurn(line), U_EDGES);
      run.push('llcross-line', LL_CROSS, U_EDGES, { alg: LL_CROSS });
      continue;
    }
    const l = run.uFor((g) => upEdge(g, 'UB') && upEdge(g, 'UL'));
    if (l < 0) fail('last-layer cross');
    run.push('llcross-align-l', uTurn(l), U_EDGES);
    run.push('llcross-l', LL_CROSS, U_EDGES, { alg: LL_CROSS });
  }
}

// ---- stage 5: last-layer edges -----------------------------------------------------------

function llEdges(run: Run) {
  const solvedAfterU = () => run.uFor((g) => goalReached(g, 'll-edges'));
  for (let guard = 0; guard < 4; guard++) {
    const done = solvedAfterU();
    if (done >= 0) {
      run.push('lledges-turn', uTurn(done), U_EDGES);
      return;
    }
    const adj = run.uFor((g) => pieceSolved(g, 'UB') && pieceSolved(g, 'UR'));
    if (adj >= 0) {
      run.push('lledges-align', uTurn(adj), U_EDGES);
      const after = applyMoves(run.f, LL_EDGES);
      const n = [0, 1, 2, 3].find((k) => goalReached(applyMoves(after, uTurn(k)), 'll-edges'));
      if (n === undefined) fail('last-layer edges');
      run.push('lledges-swap', `${LL_EDGES} ${uTurn(n)}`, U_EDGES, { alg: LL_EDGES });
      continue;
    }
    // Opposite (or no) matches: do the algorithm once, held so that afterwards two
    // neighbouring edges match (found by trying each top turn).
    const good = (g: Facelets) =>
      [0, 1, 2, 3].some((k) => {
        const h = applyMoves(g, uTurn(k));
        return goalReached(h, 'll-edges') || (pieceSolved(h, 'UB') && pieceSolved(h, 'UR'));
      });
    const a = run.uFor((g) => good(applyMoves(g, LL_EDGES)));
    run.push('lledges-align-other', uTurn(Math.max(a, 0)), U_EDGES);
    run.push('lledges-other', LL_EDGES, U_EDGES, { alg: LL_EDGES });
  }
  if (!goalReached(run.f, 'll-edges')) fail('last-layer edges');
}

// ---- stage 6: last-layer corner positions ------------------------------------------------

const cornerHome = (g: Facelets, c: CornerId) => locatePiece(g, c).position === c;

function llCornersPosition(run: Run) {
  for (let guard = 0; guard < 4 && !goalReached(run.f, 'll-corners-position'); guard++) {
    const good = U_CORNERS.find((c) => cornerHome(run.f, c));
    if (!good) {
      run.push('llcp-none', LL_CORNERS_POSITION, U_CORNERS, { alg: LL_CORNERS_POSITION });
      continue;
    }
    const front = U_CORNER_FRONT[good]!;
    const alg = heldWithFront(LL_CORNERS_POSITION, front);
    run.push('llcp-cycle', alg, U_CORNERS.filter((c) => c !== good), {
      side: sides(front),
      alg,
    });
  }
}

// ---- stage 7: last-layer corner twist ----------------------------------------------------

function llCornersTwist(run: Run) {
  const twisted = (g: Facelets, at: CornerId) => coloursAt(g, at)[0] !== 'U';
  for (let guard = 0; guard < 4; guard++) {
    if (U_CORNERS.every((c) => !twisted(run.f, c))) break;
    if (!twisted(run.f, 'UFR')) {
      // Only U between corners: bring the next twisted corner to front-right.
      const n = run.uFor((g) => twisted(g, 'UFR'));
      run.push('llct-next', uTurn(n), []);
    }
    const piece = U_CORNERS.find((c) => locatePiece(run.f, c).position === 'UFR')!;
    let times = 0;
    let g = run.f;
    while (twisted(g, 'UFR') && times < 4) {
      g = applyMoves(g, LL_CORNERS_TWIST);
      times++;
    }
    for (let k = 1; k <= times; k++) {
      run.push(k === times ? 'llct-twist-last' : 'llct-twist', LL_CORNERS_TWIST, [piece], {
        alg: LL_CORNERS_TWIST,
        times,
        n: k,
      });
    }
  }
  const n = run.uFor((g) => goalReached(g, 'solved'));
  if (n < 0) fail('last-layer corner twist');
  run.push('llct-finish', uTurn(n), U_CORNERS);
}

// ---- driver ------------------------------------------------------------------------------

export function solveBeginner(f: Facelets, opts: SolveOptions = {}): StageSolution[] {
  const v = validate(f);
  if (!v.ok) throw new Error(v.message);
  const upTo: Goal = opts.upTo ?? 'solved';
  if (goalReached(f, upTo)) return [];
  const cross = upTo === 'daisy' ? 'daisy' : (opts.cross ?? 'daisy');

  const run = new Run(f);
  const all: StageSolution[] = [];
  for (const [stage, goal] of STAGE_GOAL) {
    run.steps = [];
    if (!goalReached(run.f, goal)) {
      if (stage === 'cross') {
        // A nearly-done cross (2+ edges right relative to each other) is finished edge by edge;
        // the daisy is only for a cross that is mostly still to do.
        const nearlyDone = upTo !== 'daisy' && bestCrossAlignment(run.f).count >= 2;
        if (cross === 'daisy' && !nearlyDone) daisy(run);
        else fixCross(run);
      } else if (stage === 'corners') corners(run);
      else if (stage === 'middle') middle(run);
      else if (stage === 'll-cross') llCross(run);
      else if (stage === 'll-edges') llEdges(run);
      else if (stage === 'll-corners-position') llCornersPosition(run);
      else llCornersTwist(run);
      if (!goalReached(run.f, goal)) fail(stage);
    }
    if (run.steps.length > 0) all.push({ stage, steps: run.steps });
  }

  // Cut the solution right after the first step that reaches `upTo`.
  let g = f;
  const out: StageSolution[] = [];
  for (const s of all) {
    const steps: Step[] = [];
    for (const step of s.steps) {
      steps.push(step);
      g = applyMoves(g, step.moves);
      if (goalReached(g, upTo)) {
        out.push({ stage: s.stage, steps });
        return out;
      }
    }
    out.push({ stage: s.stage, steps });
  }
  return out;
}
