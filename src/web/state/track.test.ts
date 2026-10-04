import { describe, expect, it } from 'vitest';
import { applyMoves, type Facelets, SOLVED } from '@shared/cube';
import { trackIndex } from './track';

const moves = ['U', 'U', 'R', 'F'];
const states: Facelets[] = [SOLVED];
for (const m of moves) states.push(applyMoves(states[states.length - 1]!, [m]));

describe('trackIndex', () => {
  it('follows the next move, and undo', () => {
    expect(trackIndex(states, 0, applyMoves(SOLVED, ['U']))).toBe(1);
    expect(trackIndex(states, 1, SOLVED)).toBe(0);
  });
  it('follows an equivalent turn (U2 for U U)', () => {
    expect(trackIndex(states, 0, applyMoves(SOLVED, ['U2']))).toBe(2);
  });
  it('stays put off the path, and re-attaches after a detour', () => {
    expect(trackIndex(states, 0, applyMoves(SOLVED, ['R']))).toBe(0);
    expect(trackIndex(states, 0, applyMoves(SOLVED, ['R', "R'"]))).toBe(0);
  });
  it('prefers the nearest matching position', () => {
    // states[0] === states[4] would be ambiguous; with U U U U the nearest wins.
    const loop: Facelets[] = [SOLVED];
    for (const m of ['U', 'U', 'U', 'U']) loop.push(applyMoves(loop[loop.length - 1]!, [m]));
    expect(trackIndex(loop, 3, SOLVED)).toBe(4);
    expect(trackIndex(loop, 1, SOLVED)).toBe(0);
  });
});
