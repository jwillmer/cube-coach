// Does a pattern make sense on a given cube? Used by the page ("My cube" in Patterns) and by
// the MCP server's find_pattern.
import {
  type Facelets,
  type GoalName,
  type PieceId,
  applyMoves,
  goalReached,
  pieceSolved,
  validate,
} from '../cube';
import { type Pattern, type Stage, patternMoves } from './schema';

/** Why a pattern doesn't fit (the page shows its own translated text per code). */
export type PatternFitCode = 'invalid-cube' | 'already-done' | 'needs-earlier' | 'not-this-case';

export interface PatternFit {
  ok: boolean;
  /** U-layer pre-turn ('' | "U" | "U'" | "U2") that lines the cube up with the pattern. */
  preTurn?: string;
  /** Last-layer patterns only: a final top turn still needed after the pattern's moves to
   *  line the top up with the sides (omitted when none is needed). */
  postTurn?: string;
  /** Plain-English reason when it doesn't fit (e.g. "Your first layer isn't finished yet."). */
  reason?: string;
  /** Machine-readable reason when it doesn't fit. */
  code?: PatternFitCode;
  /** With 'needs-earlier': the first goal of the chain that is still missing. */
  missing?: GoalName;
}

export const PRE_TURNS = ['', 'U', "U'", 'U2'] as const;

/** Goal that must already be reached before a stage's patterns make sense (null = none). */
export const STAGE_NEEDS: Record<Stage, GoalName | null> = {
  cross: null,
  corners: 'cross',
  middle: 'first-layer',
  'll-cross': 'two-layers',
  'll-edges': 'll-cross',
  'll-corners-position': 'll-edges',
  'll-corners-twist': 'll-corners-position',
  next: null,
  fun: null,
};

/** Goal a stage ends with: once a cube has it, the stage's patterns have nothing left to do. */
export const STAGE_DONE: Record<Stage, GoalName | null> = {
  cross: 'cross',
  corners: 'first-layer',
  middle: 'two-layers',
  'll-cross': 'll-cross',
  'll-edges': 'll-edges',
  'll-corners-position': 'll-corners-position',
  'll-corners-twist': 'solved',
  next: null,
  fun: null,
};

/** The prerequisite chain in teaching order (the daisy is a helper, not a prerequisite). */
const CHAIN: GoalName[] = ['cross', 'first-layer', 'two-layers', 'll-cross', 'll-edges', 'll-corners-position'];

/** Pieces a one-piece-at-a-time stage fills in; progress there counts even if the stage isn't finished. */
const STAGE_SLOTS: Partial<Record<Stage, PieceId[]>> = {
  corners: ['DRF', 'DFL', 'DLB', 'DBR'],
  middle: ['FR', 'FL', 'BR', 'BL'],
};

const MISSING_TEXT: Record<GoalName, string> = {
  daisy: "Your daisy isn't made yet.",
  cross: "Your cross isn't finished yet — the bottom cross comes first.",
  'first-layer': "Your first layer isn't finished yet — the cross and corners come first.",
  'two-layers': "Your second layer isn't finished yet — the middle edges come first.",
  'll-cross': "Your top cross isn't made yet — that comes first.",
  'll-edges': "Your top edges aren't in their places yet — that comes first.",
  'll-corners-position': "Your top corners aren't in their places yet — that comes first.",
  solved: "Your cube isn't solved yet.",
};

/** Last-layer stages: the top may be off by a turn before and after the pattern. */
const LAST_LAYER: Stage[] = ['ll-cross', 'll-edges', 'll-corners-position', 'll-corners-twist'];

/** The goal is reached as the cube is, or after one turn of the top (U, U', U2). A U turn never
 *  breaks the first two layers, so for the earlier goals this is the same as goalReached. */
export function reachedAfterTopTurn(f: Facelets, goal: GoalName): boolean {
  return PRE_TURNS.some((t) => goalReached(t ? applyMoves(f, t) : f, goal));
}

const solvedCount = (f: Facelets, ids: PieceId[]) => ids.filter((id) => pieceSolved(f, id)).length;

function no(code: PatternFitCode, reason: string, missing?: GoalName): PatternFit {
  return missing ? { ok: false, code, reason, missing } : { ok: false, code, reason };
}

/**
 * A pattern fits a cube if, after a U pre-turn ('', U, U', U2), playing its moves reaches its
 * goal while the stages before the pattern's stage are already solved on that cube (and stay
 * solved at the end — corner twisting may break the first layer on the way, only the end counts).
 * Corner and middle-edge patterns also fit when they put one more piece in place without
 * breaking any, so they can be used one piece at a time.
 */
export function patternFits(p: Pattern, f: Facelets): PatternFit {
  if (!validate(f).ok) return no('invalid-cube', "Your cube isn't a real cube position yet — check the colours.");
  const stageDone = STAGE_DONE[p.stage];
  if (goalReached(f, p.goal) || (stageDone && reachedAfterTopTurn(f, stageDone))) {
    return no('already-done', 'Your cube already has this done.');
  }

  // Earlier stages count as done even when the top is off by a turn: lining it up is part of
  // the pattern's pre-turn.
  const needs = STAGE_NEEDS[p.stage];
  if (needs && !reachedAfterTopTurn(f, needs)) {
    const missing = CHAIN.find((g) => !reachedAfterTopTurn(f, g)) ?? needs;
    return no('needs-earlier', MISSING_TEXT[missing], missing);
  }

  let moves: string[];
  try {
    moves = patternMoves(p);
  } catch {
    return no('not-this-case', "This case isn't on your cube right now.");
  }
  const slots = STAGE_SLOTS[p.stage];
  const before = slots ? solvedCount(f, slots) : 0;
  for (const pre of PRE_TURNS) {
    const end = applyMoves(f, pre ? [pre, ...moves] : moves);
    if (needs && !reachedAfterTopTurn(end, needs)) continue;
    if (goalReached(end, p.goal)) return { ok: true, preTurn: pre };
    if (slots) {
      const keeps = slots.every((id) => !pieceSolved(f, id) || pieceSolved(end, id));
      if (keeps && solvedCount(end, slots) > before) return { ok: true, preTurn: pre };
    }
  }
  // Last layer: the case may match with the top ending a turn off; say which final turn lines
  // it up. Only stage goals (named), never a pieces goal, since those may name top pieces.
  if (LAST_LAYER.includes(p.stage) && typeof p.goal === 'string') {
    const goal = p.goal;
    for (const pre of PRE_TURNS) {
      const end = applyMoves(f, pre ? [pre, ...moves] : moves);
      const post = PRE_TURNS.find((t) => t && goalReached(applyMoves(end, t), goal));
      if (post) return { ok: true, preTurn: pre, postTurn: post };
    }
  }
  return no('not-this-case', "This case isn't on your cube right now.");
}
