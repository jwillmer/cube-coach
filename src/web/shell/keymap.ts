// Keyboard layouts for turning the cube ("keymaps"), and the fixed view / mode shortcuts.
// A keymap binds a key token (see keyToken) to one move. Shift on a key turns its move the
// other way, and ' / 2 (when not bound themselves) arm "other way" / "twice" for the next
// plain move — the move bar's toggles.
//
// "Speed (two hands)" is csTimer's virtual-cube keyboard layout (QWERTY), taken from
// https://github.com/cs0x7f/cstimer/blob/master/src/js/help.js (`keymap` / `funcmap`, read
// against `layouts.qwerty`). csTimer's 3 4 7 8 keys (<, >: switch puzzle) have no move here.
// csTimer is GPL-3.0; only the key → move table (a fact about its layout) is used, no code.

export type KeymapPreset = 'learning' | 'speed';
export type KeymapChoice = KeymapPreset | 'custom';
/** key token → move (e.g. "i" → "R", "k" → "R'"). */
export type Bindings = Record<string, string>;

export const KEYMAP_PRESETS: readonly KeymapPreset[] = ['learning', 'speed'];

/** Learning: the letter of the move (Shift = the other way). */
export const LEARNING: Bindings = {
  u: 'U', d: 'D', l: 'L', r: 'R', f: 'F', b: 'B',
  m: 'M', e: 'E', s: 'S', x: 'x', y: 'y', z: 'z',
};

/** csTimer virtual cube, QWERTY (source above). Row by row as on the keyboard. */
export const SPEED: Bindings = {
  // 1 2 . . 5 6 . . 9 0
  '1': "S'", '2': 'E', '5': 'M', '6': 'M', '9': "E'", '0': 'S',
  // q w e r t y u i o p
  q: "z'", w: 'B', e: "L'", r: "Lw'", t: 'x', y: 'x', u: 'Rw', i: 'R', o: "B'", p: 'z',
  // a s d f g h j k l ;
  a: "y'", s: 'D', d: 'L', f: "U'", g: "F'", h: 'F', j: 'U', k: "R'", l: "D'", ';': 'y',
  // z x c v b n m , . /
  z: 'Dw', x: "M'", c: "Uw'", v: 'Lw', b: "x'", n: "x'", m: "Rw'", ',': 'Uw', '.': "M'", '/': "Dw'",
};

export const PRESET_BINDINGS: Record<KeymapPreset, Bindings> = { learning: LEARNING, speed: SPEED };

/** Keys a move can never be bound to: they already do something else. */
export const RESERVED = new Set([' ', '?', 'escape', 'tab', 'enter', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'backspace', 'delete']);

/** Punctuation and digits by physical key, so Shift (";" → ":") still finds the binding. */
const CODE_TOKENS: Record<string, string> = {
  Semicolon: ';', Comma: ',', Period: '.', Slash: '/', Quote: "'", BracketLeft: '[', BracketRight: ']',
  Minus: '-', Equal: '=', Backquote: '`', Backslash: '\\',
  Digit0: '0', Digit1: '1', Digit2: '2', Digit3: '3', Digit4: '4', Digit5: '5', Digit6: '6', Digit7: '7', Digit8: '8', Digit9: '9',
};

/**
 * The token a key press is bound by: letters as typed (so U is U on every layout), other
 * printable keys by their unshifted character. Null for keys that cannot be bound.
 */
export function keyToken(e: Pick<KeyboardEvent, 'key' | 'code'>): string | null {
  if (e.key.length === 1 && /\p{L}/u.test(e.key)) return e.key.toLowerCase();
  const byCode = CODE_TOKENS[e.code];
  if (byCode) return byCode;
  if (e.key.length === 1 && e.key !== ' ') return e.key.toLowerCase();
  return null;
}

/** How a token is shown on a key cap. */
export function keyLabel(token: string): string {
  return token.toUpperCase();
}

/** The move a key turns, with Shift (other way) and the armed modifier applied. */
export function resolveMove(bindings: Bindings, token: string, shift: boolean, armed: '' | "'" | '2'): string | null {
  const move = bindings[token];
  if (!move) return null;
  if (shift) return invert(move);
  if (armed && /^[A-Za-z]w?$/.test(move)) return move + armed;
  return move;
}

export function invert(move: string): string {
  if (move.endsWith('2')) return move;
  return move.endsWith("'") ? move.slice(0, -1) : `${move}'`;
}

/** Keys bound to `move` (exact) — e.g. keysFor(SPEED, "R'") → ["k"]. */
export function keysFor(bindings: Bindings, move: string): string[] {
  return Object.keys(bindings).filter((k) => bindings[k] === move);
}

/**
 * How to press `move`, as key chords: a direct key first, else Shift + the key of its opposite
 * (Learning's R' = Shift+R). Empty when no key turns it.
 */
export function chordsFor(bindings: Bindings, move: string): string[][] {
  const direct = keysFor(bindings, move).map((k) => [keyLabel(k)]);
  if (direct.length) return direct;
  if (move.endsWith('2')) return [];
  return keysFor(bindings, invert(move)).map((k) => ['Shift', keyLabel(k)]);
}

/** aria-keyshortcuts value for a move ("K", "Shift+R"). */
export function ariaKeys(bindings: Bindings, move: string): string | undefined {
  const chords = chordsFor(bindings, move);
  return chords.length ? chords.map((c) => c.join('+')).join(' ') : undefined;
}

/** Bind `token` to `move`. Returns the new bindings and the move the key was taken from, if any. */
export function bind(bindings: Bindings, move: string, token: string): { bindings: Bindings; tookFrom: string | null } {
  const previous = bindings[token];
  const next: Bindings = {};
  // One key per move in a custom layout: the move's old key is freed.
  for (const [k, m] of Object.entries(bindings)) if (m !== move && k !== token) next[k] = m;
  next[token] = move;
  return { bindings: next, tookFrom: previous && previous !== move ? previous : null };
}

/** Remove every key from `move`. */
export function unbind(bindings: Bindings, move: string): Bindings {
  return Object.fromEntries(Object.entries(bindings).filter(([, m]) => m !== move));
}

/** Moves offered in the custom editor: every family, clockwise and the other way. */
export const EDITABLE_FAMILIES = ['U', 'D', 'L', 'R', 'F', 'B', 'M', 'E', 'S', 'x', 'y', 'z', 'Uw', 'Dw', 'Lw', 'Rw', 'Fw', 'Bw'] as const;
export const EDITABLE_MOVES: readonly string[] = EDITABLE_FAMILIES.flatMap((f) => [f, `${f}'`]);

// --- view and mode shortcuts (Alt + physical key; macOS turns Alt+letter into symbols) -----
// Not Alt+digits: Chrome and Firefox on Linux/Windows keep those for switching browser tabs.
export type ViewAction = 'lock' | 'skeleton' | 'nextView' | 'prevView' | 'resetView' | 'nextMode' | 'prevMode' | 'focus';

/** Alt shortcuts by KeyboardEvent.code, never clashing with a move key (moves ignore Alt). */
export function viewAction(e: Pick<KeyboardEvent, 'code' | 'altKey' | 'shiftKey' | 'ctrlKey' | 'metaKey'>): ViewAction | null {
  if (!e.altKey || e.ctrlKey || e.metaKey) return null;
  switch (e.code) {
    case 'KeyK':
      return 'lock';
    case 'KeyT':
      return 'skeleton';
    case 'KeyV':
      return e.shiftKey ? 'prevView' : 'nextView';
    case 'Digit0':
    case 'Numpad0':
      return 'resetView';
    case 'KeyM':
      return e.shiftKey ? 'prevMode' : 'nextMode';
    case 'KeyF':
      return e.shiftKey ? null : 'focus';
    default:
      return null;
  }
}

/** The chord shown for each view action. */
export const VIEW_KEYS: Record<ViewAction, string[]> = {
  lock: ['Alt', 'K'],
  skeleton: ['Alt', 'T'],
  nextView: ['Alt', 'V'],
  prevView: ['Alt', 'Shift', 'V'],
  resetView: ['Alt', '0'],
  nextMode: ['Alt', 'M'],
  prevMode: ['Alt', 'Shift', 'M'],
  focus: ['Alt', 'F'],
};
