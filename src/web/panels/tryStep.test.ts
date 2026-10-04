import { describe, expect, it } from 'vitest';
import { applyMoves, type Facelets, SOLVED } from '@shared/cube';
import { tryStatus } from './tryStep';

// A two-step "pattern": step 0 = U U (moves 0..2), step 1 = R F (moves 2..4).
const moves = ['U', 'U', 'R', 'F'];
const states: Facelets[] = [SOLVED];
for (const m of moves) states.push(applyMoves(states[states.length - 1]!, [m]));
const step0 = { moves, states, start: 0, end: 2 };
const after = (...ms: string[]) => applyMoves(SOLVED, ms);

describe('tryStatus', () => {
  it('at the step start: on the path, hint is the first move', () => {
    expect(tryStatus({ ...step0, facelets: SOLVED })).toEqual({ solved: false, exact: false, at: 0, nextMove: 'U' });
  });

  it('the exact moves solve the step', () => {
    expect(tryStatus({ ...step0, facelets: after('U', 'U') })).toMatchObject({ solved: true, exact: true, at: 2 });
  });

  it('a different but equivalent sequence (U2 for U U) solves the step', () => {
    expect(tryStatus({ ...step0, facelets: after('U2') })).toMatchObject({ solved: true, exact: true });
    expect(tryStatus({ ...step0, facelets: after("U'", "U'") })).toMatchObject({ solved: true });
  });

  it('a detour (R then R\') puts the learner back on the path, then success', () => {
    const off = tryStatus({ ...step0, facelets: after('R') });
    expect(off).toEqual({ solved: false, exact: false, at: null, nextMove: null });
    expect(tryStatus({ ...step0, facelets: after('R', "R'") })).toMatchObject({ at: 0, nextMove: 'U' });
    expect(tryStatus({ ...step0, facelets: after('R', "R'", 'U', 'U') }).solved).toBe(true);
  });

  it('the hint follows where the learner actually is', () => {
    expect(tryStatus({ ...step0, facelets: after('U') })).toMatchObject({ at: 1, nextMove: 'U' });
    const step1 = { moves, states, start: 2, end: 4 };
    expect(tryStatus({ ...step1, facelets: after('U2', 'R') })).toMatchObject({ at: 3, nextMove: 'F' });
  });

  it('last step: reaching the pattern goal counts even if the picture differs', () => {
    const step1 = { moves, states, start: 2, end: 4, lastStep: true };
    // goal = these pieces solved; the cube at SOLVED reaches any goal.
    const reached = tryStatus({ ...step1, facelets: SOLVED, goal: 'solved' });
    expect(reached).toMatchObject({ solved: true, exact: false, nextMove: null });
    // Not on the last step: the goal alone does not count.
    expect(tryStatus({ ...step1, lastStep: false, facelets: SOLVED, goal: 'solved' }).solved).toBe(false);
  });
});
