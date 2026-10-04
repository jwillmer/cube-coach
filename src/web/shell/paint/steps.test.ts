import { describe, expect, it } from 'vitest';
import { SOLVED, applyMoves } from '@shared/cube';
import { OFFSET, STEPS, SUMMARY, blankPaint, grip, stepRotation, transition } from './steps';

describe('paint steps', () => {
  const scrambled = applyMoves(SOLVED, "R U2 F' L D B2 R' U' F2 D' L2 B U");

  it('each grip shows its side at the front in facelet order', () => {
    for (let s = 0; s < STEPS.length; s++) {
      const face = STEPS[s]!;
      const seen = applyMoves(scrambled, stepRotation(s)).slice(OFFSET.F, OFFSET.F + 9);
      expect(seen).toBe(scrambled.slice(OFFSET[face], OFFSET[face] + 9));
    }
  });

  it('the start colour stays at the bottom for the four sides', () => {
    for (let s = 0; s < 4; s++) expect(applyMoves(SOLVED, stepRotation(s))[31]).toBe('D');
    expect(grip(4).top).toBe('B');
    expect(grip(5).top).toBe('F');
  });

  it('transitions are the re-grips the instructions describe', () => {
    expect(transition(0, 1)).toEqual(['y']);
    expect(transition(1, 2)).toEqual(['y']);
    expect(transition(2, 3)).toEqual(['y']);
    expect(transition(3, 4)).toEqual(['y', "x'"]);
    expect(transition(4, 5)).toEqual(['x2']);
    expect(transition(5, SUMMARY)).toEqual(["x'"]);
    for (let a = 0; a <= SUMMARY; a++)
      for (let b = 0; b <= SUMMARY; b++)
        expect(applyMoves(applyMoves(SOLVED, stepRotation(a)), transition(a, b))).toBe(
          applyMoves(SOLVED, stepRotation(b)),
        );
  });

  it('a blank paint knows only the centres', () => {
    expect(blankPaint().replaceAll('?', '')).toBe('URFDLB');
  });
});
