import { describe, expect, it } from 'vitest';
import { parseMoves } from '@shared/cube';
import { ariaKeys, bind, chordsFor, EDITABLE_MOVES, keyToken, LEARNING, resolveMove, SPEED, unbind, viewAction } from './keymap';

const ev = (key: string, code: string) => ({ key, code });
const alt = (code: string, shiftKey = false) => ({ code, altKey: true, shiftKey, ctrlKey: false, metaKey: false });

describe('keymap', () => {
  it('Speed is csTimer: home row keys', () => {
    expect([SPEED.i, SPEED.k, SPEED.d, SPEED.e, SPEED.j, SPEED.f, SPEED.s, SPEED.l, SPEED.h, SPEED.g, SPEED.w, SPEED.o, SPEED[';'], SPEED.a]).toEqual(
      ['R', "R'", 'L', "L'", 'U', "U'", 'D', "D'", 'F', "F'", 'B', "B'", 'y', "y'"],
    );
  });

  it('every preset move is a valid move', () => {
    for (const m of [...Object.values(SPEED), ...Object.values(LEARNING), ...EDITABLE_MOVES]) expect(parseMoves(m)).toHaveLength(1);
  });

  it('tokens: letters as typed, punctuation by physical key', () => {
    expect(keyToken(ev('U', 'KeyU'))).toBe('u');
    expect(keyToken(ev(':', 'Semicolon'))).toBe(';');
    expect(keyToken(ev("'", 'Quote'))).toBe("'");
    expect(keyToken(ev('"', 'Digit2'))).toBe('2');
    expect(keyToken(ev(' ', 'Space'))).toBeNull();
    expect(keyToken(ev('ArrowLeft', 'ArrowLeft'))).toBeNull();
  });

  it('Learning: Shift and the armed modifier', () => {
    expect(resolveMove(LEARNING, 'r', false, '')).toBe('R');
    expect(resolveMove(LEARNING, 'r', true, '')).toBe("R'");
    expect(resolveMove(LEARNING, 'r', false, '2')).toBe('R2');
    expect(resolveMove(LEARNING, 'q', false, '')).toBeNull();
    expect(chordsFor(LEARNING, "R'")).toEqual([['Shift', 'R']]);
    expect(ariaKeys(SPEED, "R'")).toBe('K');
  });

  it('Speed: primes are their own keys, Shift inverts', () => {
    expect(resolveMove(SPEED, 'k', false, '')).toBe("R'");
    expect(resolveMove(SPEED, 'k', true, '')).toBe('R');
    expect(resolveMove(SPEED, 'k', false, '2')).toBe("R'");
  });

  it('custom binding reports the move the key was taken from', () => {
    const r = bind(LEARNING, 'U', 'r');
    expect(r.tookFrom).toBe('R');
    expect(r.bindings.r).toBe('U');
    expect(r.bindings.u).toBeUndefined(); // U's old key is freed
    expect(bind(LEARNING, 'U', 'q').tookFrom).toBeNull();
    expect(unbind(LEARNING, 'R').r).toBeUndefined();
  });

  it('view keys by physical key, only with Alt', () => {
    expect(viewAction(alt('KeyK'))).toBe('lock');
    expect(viewAction(alt('KeyV', true))).toBe('prevView');
    expect(viewAction(alt('KeyM'))).toBe('nextMode');
    expect(viewAction(alt('KeyM', true))).toBe('prevMode');
    expect(viewAction(alt('KeyF'))).toBe('focus');
    expect(viewAction(alt('Digit1'))).toBeNull();
    expect(viewAction({ ...alt('KeyK'), altKey: false })).toBeNull();
    expect(viewAction({ ...alt('KeyK'), ctrlKey: true })).toBeNull();
  });
});
