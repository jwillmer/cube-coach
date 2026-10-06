// Under the cube: a compact beginner move bar. Six face buttons in the user's colours, an
// "other way" (') and a "twice" (2) modifier you tap before a face, undo / redo, and — in My cube
// only — the middle-layer and whole-cube turns behind "More". Fits phones without scrolling.
// With a mouse, hovering (or keyboard focus) shows each button's key shortcut. The line that
// explains ' and 2 shows only until they have been used once, so the bar stays small after.
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { loadStored, saveStored } from '../storage';
import { useTranslation } from 'react-i18next';
import type { Face } from '@shared/cube';
import { useCube } from '../state/cube';
import { useKeymap, useSettings } from '../state/settings';
import { ariaKeys } from './keymap';
import { chordText } from './ShortcutsPanel';
import { type MoveModifier, useMoveBar } from './moveBar';
import { IconButton, RedoIcon, UndoIcon } from './ui';

const FACES: readonly Face[] = ['U', 'D', 'L', 'R', 'F', 'B'];
const EXTRA = ['M', 'E', 'S', 'x', 'y', 'z'] as const;
type Modifier = MoveModifier;
const MOD_HINT_KEY = 'hint.moveBarModifiers.v1';

/** Has the user turned with ' or 2 once? Then the explaining line is gone for good. */
function useModifierLearned(mod: Modifier): boolean {
  const [learned, setLearned] = useState(() => loadStored(MOD_HINT_KEY, z.boolean(), false));
  const armed = useRef(false);
  useEffect(() => {
    if (mod) armed.current = true;
    else if (armed.current && !learned) {
      // Disarmed after being armed (a turn was made, or tapped off): learned.
      setLearned(true);
      saveStored(MOD_HINT_KEY, true);
    }
  }, [mod, learned]);
  return learned;
}

/** The key-shortcut tooltip: only on devices with a real pointer that can hover, or on focus. */
function KeyTip({ children }: { children: ReactNode }) {
  return (
    <span
      role="tooltip"
      className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-1.5 hidden -translate-x-1/2 rounded-md bg-[var(--text)] px-2 py-1 font-sans text-[12px] font-medium whitespace-nowrap text-[var(--bg)] shadow-[var(--shadow)] group-focus-visible:block [@media(hover:hover)_and_(pointer:fine)]:group-hover:block"
    >
      {children}
    </span>
  );
}

const KEY_BASE =
  'relative flex h-11 min-w-0 items-center justify-center rounded-[10px] font-display text-[17px] font-semibold transition active:scale-95';

export default function MoveButtons() {
  const { t } = useTranslation('shell');
  const { t: tk } = useTranslation('keys');
  const { bindings } = useKeymap();
  const keyOf = (m: string) => chordText(bindings, m, tk('moves.noKey'), tk('moves.or'));
  const cube = useCube();
  const { colours } = useSettings().settings.scheme;
  const { setHighlightMove } = cube;
  const { modifier: mod, setModifier: setMod } = useMoveBar();
  const [more, setMore] = useState(false);
  const learned = useModifierLearned(mod);
  // Middle layers and whole-cube turns are for My cube only, never for beginner practice.
  const extrasAllowed = cube.mode === 'mycube';
  const showExtra = extrasAllowed && more;
  // A hovered button can unmount under the mouse (bar hidden): don't leave its layer lit.
  useEffect(() => () => setHighlightMove(null), [setHighlightMove]);

  const turn = (base: string) => {
    void cube.turn(base + mod).catch(() => undefined);
    setMod('');
    setHighlightMove(null);
  };
  const toggleMod = (m: Modifier) => setMod(mod === m ? '' : m);

  const moveKey = (base: string, face?: Face) => {
    const move = base + mod;
    const prime = `${base}'`;
    const shortcuts = [ariaKeys(bindings, base), ariaKeys(bindings, prime)].filter(Boolean).join(' ');
    return (
      <button
        key={base}
        type="button"
        aria-label={t('moveBar.turn', { move })}
        aria-keyshortcuts={shortcuts || undefined}
        onClick={() => turn(base)}
        onPointerEnter={(e) => e.pointerType === 'mouse' && setHighlightMove(move)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setHighlightMove(null)}
        className={`${KEY_BASE} group text-[var(--text)] hover:bg-[var(--surface-2)]`}
      >
        <KeyTip>{tk('tip.turn', { move: base, key: keyOf(base), prime, primeKey: keyOf(prime) })}</KeyTip>
        {face && (
          <span
            aria-hidden="true"
            className="absolute top-1.5 left-1.5 size-2 rounded-[3px] ring-1 ring-black/15"
            style={{ background: colours[face] }}
          />
        )}
        {move}
      </button>
    );
  };

  const modKey = (m: Exclude<Modifier, ''>, label: string, keyTip: string) => (
    <button
      type="button"
      aria-pressed={mod === m}
      aria-label={label}
      aria-keyshortcuts={bindings[m] ? undefined : m}
      onClick={() => toggleMod(m)}
      className={`${KEY_BASE} group w-11 shrink-0 ${
        mod === m
          ? 'bg-[var(--accent)] text-[var(--accent-text)]'
          : 'text-[var(--text)] hover:bg-[var(--surface-2)]'
      }`}
    >
      <KeyTip>{keyTip}</KeyTip>
      <span className={m === "'" ? 'text-[26px] leading-none' : undefined}>{m}</span>
    </button>
  );

  const hint = mod === "'" ? t('moveBar.hintPrime') : mod === '2' ? t('moveBar.hintTwice') : t('moveBar.hint');

  return (
    <nav aria-label={t('moveBar.label')} className="@container flex shrink-0 flex-col gap-1 px-2 pb-1.5">
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        {/* faces: a full row on phones, inline on wider screens */}
        <div className="grid w-full grid-cols-6 gap-0.5 rounded-xl bg-[var(--surface)] p-0.5 shadow-[var(--shadow)] @2xl:order-2 @2xl:w-[19rem]">
          {FACES.map((f) => moveKey(f, f))}
        </div>
        <div className="flex shrink-0 rounded-xl bg-[var(--surface)] p-0.5 shadow-[var(--shadow)] @2xl:order-0">
          <IconButton label={t('header.undo')} disabled={!cube.canUndo} onClick={() => void cube.undo()}>
            <UndoIcon className="size-5" />
          </IconButton>
          <IconButton label={t('header.redo')} disabled={!cube.canRedo} onClick={() => void cube.redo()}>
            <RedoIcon className="size-5" />
          </IconButton>
        </div>
        <div
          role="group"
          aria-label={t('moveBar.modifiers')}
          className="flex shrink-0 gap-0.5 rounded-xl bg-[var(--surface)] p-0.5 shadow-[var(--shadow)] @2xl:order-1"
        >
          {modKey("'", t('moveBar.prime'), bindings["'"] ? tk('moves.shift') : t('moveBar.keyPrime'))}
          {modKey('2', t('moveBar.twice'), bindings['2'] ? tk('tip.twiceNone') : t('moveBar.keyTwice'))}
        </div>
        {!learned && (
          <p
            aria-live="polite"
            className={`min-w-0 flex-1 text-[11.5px] leading-[1.25] text-[var(--muted)] @2xl:order-3 ${
              extrasAllowed ? 'hidden @[22rem]:block' : ''
            }`}
          >
            <span className="line-clamp-3">{hint}</span>
          </p>
        )}
        {extrasAllowed && (
          <button
            type="button"
            aria-expanded={more}
            onClick={() => setMore((v) => !v)}
            className="ml-auto flex h-11 shrink-0 items-center rounded-xl px-2.5 text-[14px] font-semibold text-[var(--accent)] hover:bg-[var(--surface-2)] @2xl:order-4"
          >
            {more ? t('moveBar.less') : t('moveBar.more')}
          </button>
        )}
      </div>
      {showExtra && (
        <div
          role="group"
          aria-label={t('moveBar.extraLabel')}
          className="grid w-full grid-cols-6 gap-0.5 rounded-xl bg-[var(--surface)] p-0.5 shadow-[var(--shadow)] @2xl:w-[19rem]"
        >
          {EXTRA.map((m) => moveKey(m))}
        </div>
      )}
    </nav>
  );
}
