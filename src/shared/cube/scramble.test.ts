import { expect, it } from 'vitest';
import { SOLVED, applyMoves, parseMoves, randomScramble, validate } from './index';

it('randomScramble gives a parseable, valid, unsolved scramble', async () => {
  const s = await randomScramble();
  const moves = parseMoves(s);
  expect(moves.length).toBeGreaterThan(10);
  const f = applyMoves(SOLVED, moves);
  expect(f).not.toBe(SOLVED);
  expect(validate(f)).toEqual({ ok: true });
}, 60000);
