// Small hooks for the shell: media queries, viewport height and keyboard shortcuts.
import { useEffect, useState } from 'react';
import type { ViewPreset } from '../cube3d/types';
import { MODES, useCube } from '../state/cube';
import { useKeymap } from '../state/settings';
import { keyToken, resolveMove, viewAction } from './keymap';
import { useFocusView } from './focusView';
import { useMoveBar } from './moveBar';

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const on = () => setMatches(mql.matches);
    on();
    mql.addEventListener('change', on);
    return () => mql.removeEventListener('change', on);
  }, [query]);
  return matches;
}

export function useViewportHeight(): number {
  const [h, setH] = useState(() => window.innerHeight);
  useEffect(() => {
    const on = () => setH(window.visualViewport?.height ?? window.innerHeight);
    window.addEventListener('resize', on);
    window.visualViewport?.addEventListener('resize', on);
    return () => {
      window.removeEventListener('resize', on);
      window.visualViewport?.removeEventListener('resize', on);
    };
  }, []);
  return h;
}

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (target as HTMLInputElement).type;
    return !['button', 'checkbox', 'radio', 'range', 'color'].includes(type);
  }
  return false;
}

const VIEW_ORDER: readonly ViewPreset[] = ['front-right', 'front-left', 'below'];

/** Ask the page to open Settings → Keyboard (the shortcuts panel). */
export function openShortcuts(): void {
  window.dispatchEvent(new CustomEvent('cube:show-tab', { detail: 'keys' }));
}

/**
 * Desktop shortcuts. Turning keys come from the active keymap (Learning: U D L R F B M E S X Y Z;
 * Shift = the other way; ' or 2 first arms "other way" / "twice" for the next letter, like the
 * move bar's toggles). Ctrl+Z / Ctrl+Shift+Z undo and redo, Space play/pause, ←/→ one move,
 * Alt+←/→ one step. Turning and undo/redo only work while the move bar is shown (My cube, or
 * Learn's "Try it yourself"). View and mode keys (Alt+K/T/V/0/M/F, see keymap.ts) and "?" work
 * everywhere except while typing.
 */
export function useKeyboardShortcuts(): void {
  const cube = useCube();
  const { bindings } = useKeymap();
  const { visible: turnsOn, modifier, setModifier } = useMoveBar();
  const { focus, setFocus } = useFocusView();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || isTyping(e.target)) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      const action = viewAction(e);
      if (action) {
        e.preventDefault();
        if (e.repeat && action !== 'nextView' && action !== 'prevView') return;
        switch (action) {
          case 'lock':
            cube.setViewLocked(!cube.viewLocked);
            break;
          case 'skeleton':
            cube.setSkeleton(!cube.skeleton);
            break;
          case 'nextView':
          case 'prevView': {
            const i = cube.viewPreset ? VIEW_ORDER.indexOf(cube.viewPreset) : -1;
            const n = VIEW_ORDER.length;
            const next = action === 'nextView' ? (i + 1) % n : i < 0 ? n - 1 : (i - 1 + n) % n;
            cube.setViewPreset(VIEW_ORDER[next]!);
            break;
          }
          case 'resetView':
            cube.resetView();
            break;
          case 'focus':
            setFocus(!focus);
            break;
          default: {
            // Round the header's modes: My cube → Learn → Patterns → My cube.
            const n = MODES.length;
            const i = MODES.indexOf(cube.mode);
            cube.setMode(MODES[(i + (action === 'nextMode' ? 1 : n - 1)) % n]!);
          }
        }
        return;
      }
      // Esc leaves the focus view (panels on top handle their own Esc first).
      if (e.key === 'Escape' && focus) {
        e.preventDefault();
        setFocus(false);
        return;
      }
      if (e.key === '?' && !ctrl && !e.altKey) {
        e.preventDefault();
        openShortcuts();
        return;
      }

      if (ctrl && !e.altKey && (key === 'z' || key === 'y')) {
        if (!turnsOn) return;
        e.preventDefault();
        if (key === 'y' || e.shiftKey) void cube.redo();
        else void cube.undo();
        return;
      }
      if (ctrl) return;

      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        if (!cube.player.pattern) return;
        e.preventDefault();
        const forward = e.key === 'ArrowRight';
        if (e.altKey) void (forward ? cube.stepForward() : cube.stepBack());
        else void (forward ? cube.moveForward() : cube.moveBack());
        return;
      }
      if (e.key === ' ') {
        if (!cube.player.pattern) return;
        // Space on a focused button should still press that button.
        if (e.target instanceof HTMLButtonElement) return;
        e.preventDefault();
        if (cube.player.playing) cube.pause();
        else cube.play();
        return;
      }
      if (e.altKey || e.repeat || !turnsOn) return;
      const token = keyToken(e);
      if (!token) return;
      const move = resolveMove(bindings, token, e.shiftKey, modifier);
      if (move) {
        e.preventDefault();
        void cube.turn(move).catch(() => undefined);
        setModifier('');
        return;
      }
      // Unbound ' and 2 arm the next turn (Shift+' is a " on many layouts: same key).
      if ((token === "'" || token === '2') && !e.shiftKey) {
        e.preventDefault();
        setModifier(modifier === token ? '' : token);
      }
    };
    // Firefox on Windows opens its menu bar when Alt is released: not after one of our combos.
    let altCombo = false;
    const onDown = (e: KeyboardEvent) => {
      if (e.key !== 'Alt') altCombo = viewAction(e) !== null && !isTyping(e.target);
      onKey(e);
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt' && altCombo) e.preventDefault();
      if (e.key === 'Alt') altCombo = false;
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, [cube, bindings, turnsOn, modifier, setModifier, focus, setFocus]);
}
