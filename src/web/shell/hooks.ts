// Small hooks for the shell: media queries, viewport height and keyboard shortcuts.
import { useEffect, useState } from 'react';
import { useCube } from '../state/cube';
import { useMoveBar } from './moveBar';
import { KEY_TO_MOVE } from './moves';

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

/**
 * Desktop shortcuts: U D L R F B M E S X Y Z turn (Shift = prime; ' or 2 first arms "other way"
 * or "twice" for the next letter, like the move bar's toggles), Ctrl+Z / Ctrl+Shift+Z undo
 * and redo, Space play/pause, ←/→ one move, Alt+←/→ one step. Turning and undo/redo only
 * work while the move bar is shown (My cube, or Learn's "Try it yourself").
 */
export function useKeyboardShortcuts(): void {
  const cube = useCube();
  const { visible: turnsOn, modifier, setModifier } = useMoveBar();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || isTyping(e.target)) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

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
      if (e.key === "'" || e.key === '2') {
        e.preventDefault();
        setModifier(modifier === e.key ? '' : e.key);
        return;
      }
      const family = KEY_TO_MOVE[key];
      if (!family) return;
      e.preventDefault();
      void cube.turn(family + (e.shiftKey ? "'" : modifier)).catch(() => undefined);
      setModifier('');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cube, turnsOn, modifier, setModifier]);
}
