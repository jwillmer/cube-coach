// The one cube on the page: its facelets, undo/redo history, the animation queue and the
// step player. Every turn — free or from the player — goes through one queue so animations
// never overlap: animate on the 3D view first, then commit the new facelets.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { flushSync } from 'react-dom';
import { z } from 'zod';
import {
  type Facelets,
  type PieceId,
  PIECES,
  SOLVED,
  applyMoves,
  invertMove,
  isFaceletString,
  parseMoves,
  validate,
} from '@shared/cube';
import { type Pattern, PatternSchema, patternMoves, patternStart, verifyPattern } from '@shared/patterns';
import type { CubeViewHandle } from '../cube3d/types';
import { KEYS, loadStored, saveStored } from '../storage';
import { usePatterns } from './patterns';
import { useSettings } from './settings';
import type { CubeApi, PlayerState } from './types';

/** Milliseconds per quarter turn at speed 1. Half turns take 1.5×. */
const BASE_MS = 300;
/** goTo animates when at most this many moves away, otherwise it jumps. */
const MAX_ANIMATED_JUMP = 6;

export interface CubeExtras {
  /** A pattern is loaded but the cube no longer matches the player position ("you left the solution"). */
  detached: boolean;
  /** Ref the page passes to <CubeView>. */
  viewRef: RefObject<CubeViewHandle | null>;
  resetView(): void;
}

export type CubeContextValue = CubeApi & CubeExtras;

interface Loaded {
  pattern: Pattern;
  moves: string[];
  stepStarts: number[];
  /** states[i] = the cube after the first i pattern moves (states[0] = start). */
  states: Facelets[];
}

// --- share links ---------------------------------------------------------------------------

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): string {
  const b64 = s.replaceAll('-', '+').replaceAll('_', '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

function pageUrl(): string {
  return window.location.origin + window.location.pathname + window.location.search;
}

/** A link that opens the page with this cube position. */
export function cubeShareUrl(f: Facelets): string {
  return `${pageUrl()}#s=${f}`;
}

/** A link that opens the page with this pattern loaded in the player. */
export function patternShareUrl(p: Pattern): string {
  return `${pageUrl()}#p=${toBase64Url(JSON.stringify(p))}`;
}

export function decodeSharedPattern(encoded: string): Pattern | null {
  try {
    const parsed = PatternSchema.safeParse(JSON.parse(fromBase64Url(encoded)));
    if (!parsed.success || !verifyPattern(parsed.data).ok) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

// --- helpers -------------------------------------------------------------------------------

function prepare(pattern: Pattern): Loaded | null {
  try {
    const start = patternStart(pattern);
    const stepStarts: number[] = [];
    let n = 0;
    for (const step of pattern.steps) {
      stepStarts.push(n);
      n += parseMoves(step.moves).length;
    }
    const moves = patternMoves(pattern);
    const states = [start];
    for (const m of moves) states.push(applyMoves(states[states.length - 1]!, [m]));
    return { pattern, moves, stepStarts, states };
  } catch {
    return null;
  }
}

/** Step that contains the next move, or the last step when finished. */
function stepOf(stepStarts: number[], index: number): number {
  let s = 0;
  for (let i = 0; i < stepStarts.length; i++) if (stepStarts[i]! <= index) s = i;
  return s;
}

const StoredCube = z.object({
  facelets: z.string().refine(isFaceletString),
  skeleton: z.boolean(),
  pinned: z.array(z.enum(PIECES)),
});
type StoredCube = z.infer<typeof StoredCube>;

const CubeContext = createContext<CubeContextValue | null>(null);

export function CubeProvider({ children }: { children: ReactNode }) {
  const { settings } = useSettings();
  const patterns = usePatterns();

  const initial = useMemo<StoredCube>(
    () => loadStored(KEYS.cube, StoredCube, { facelets: SOLVED, skeleton: false, pinned: [] }),
    [],
  );

  const [facelets, setFaceletsState] = useState<Facelets>(initial.facelets);
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [playing, setPlaying] = useState(false);
  const [busyCount, setBusyCount] = useState(0);
  const [skeleton, setSkeleton] = useState(initial.skeleton);
  const [pinned, setPinned] = useState<PieceId[]>(initial.pinned);
  const [highlightMove, setHighlightMove] = useState<string | null>(null);
  const [, setHistVersion] = useState(0);

  const viewRef = useRef<CubeViewHandle | null>(null);
  /** Where the cube will be once every queued animation has finished. */
  const planned = useRef({ facelets: initial.facelets, index: 0 });
  const queue = useRef<Promise<void>>(Promise.resolve());
  const generation = useRef(0);
  const past = useRef<string[]>([]);
  const future = useRef<string[]>([]);
  const loadedRef = useRef<Loaded | null>(null);
  const speedRef = useRef(settings.speed);
  speedRef.current = settings.speed;

  const bumpHistory = () => setHistVersion((v) => v + 1);

  useEffect(() => {
    saveStored(KEYS.cube, { facelets, skeleton, pinned } satisfies StoredCube);
  }, [facelets, skeleton, pinned]);

  const durationFor = (move: string) => (BASE_MS / speedRef.current) * (move.includes('2') ? 1.5 : 1);

  /** Queue one animated move; `nextIndex` is the player index once it has been applied. */
  const enqueue = useCallback((move: string, nextIndex: number): Promise<void> => {
    const gen = generation.current;
    const next = applyMoves(planned.current.facelets, [move]);
    planned.current = { facelets: next, index: nextIndex };
    setBusyCount((b) => b + 1);
    const run = queue.current.then(async () => {
      try {
        if (gen !== generation.current) return;
        try {
          await viewRef.current?.animateMove(move, durationFor(move));
        } catch {
          // A failed animation must not lose the move: commit it anyway.
        }
        if (gen !== generation.current) return;
        flushSync(() => {
          setFaceletsState(next);
          setIndex(nextIndex);
        });
      } finally {
        setBusyCount((b) => b - 1);
      }
    });
    queue.current = run.catch(() => undefined);
    return run;
  }, []);

  /** Jump without animation; drops anything still queued. */
  const setInstant = useCallback((f: Facelets, idx: number) => {
    generation.current++;
    queue.current = Promise.resolve();
    planned.current = { facelets: f, index: idx };
    setFaceletsState(f);
    setIndex(idx);
  }, []);

  const clearHistory = () => {
    past.current = [];
    future.current = [];
    bumpHistory();
  };

  const attached = (p = planned.current) => {
    const l = loadedRef.current;
    return !!l && l.states[p.index] === p.facelets;
  };

  /**
   * Player index after a free move: one ahead if the cube now shows the next pattern position,
   * one back if it shows the previous one (undo), otherwise unchanged (= detached).
   */
  const indexAfterFreeMove = (move: string): number => {
    const l = loadedRef.current;
    const { facelets: f, index: i } = planned.current;
    if (!l) return i;
    const next = applyMoves(f, [move]);
    if (l.states[i + 1] === next) return i + 1;
    if (i > 0 && l.states[i - 1] === next) return i - 1;
    return i;
  };

  const freeMove = useCallback(
    (move: string) => enqueue(move, indexAfterFreeMove(move)),
    [enqueue],
  );

  const turns = useCallback(
    async (moves: string[] | string) => {
      const tokens = typeof moves === 'string' ? parseMoves(moves) : moves.flatMap((m) => parseMoves(m));
      if (!tokens.length) return;
      setPlaying(false);
      let last: Promise<void> = Promise.resolve();
      for (const t of tokens) {
        past.current.push(t);
        last = freeMove(t);
      }
      future.current = [];
      bumpHistory();
      await last;
    },
    [freeMove],
  );

  const turn = useCallback((move: string) => turns(move), [turns]);

  const undo = useCallback(async () => {
    const move = past.current.pop();
    if (!move) return;
    future.current.push(move);
    bumpHistory();
    setPlaying(false);
    await freeMove(invertMove(move));
  }, [freeMove]);

  const redo = useCallback(async () => {
    const move = future.current.pop();
    if (!move) return;
    past.current.push(move);
    bumpHistory();
    setPlaying(false);
    await freeMove(move);
  }, [freeMove]);

  const setFacelets = useCallback(
    (f: Facelets) => {
      setPlaying(false);
      setInstant(f, planned.current.index);
      clearHistory();
    },
    [setInstant],
  );

  // --- player ------------------------------------------------------------------------------

  const loadPattern = useCallback(
    (p: Pattern) => {
      const l = prepare(p);
      if (!l) return;
      loadedRef.current = l;
      setLoaded(l);
      setPlaying(false);
      setInstant(l.states[0]!, 0);
      clearHistory();
    },
    [setInstant],
  );

  const clearPattern = useCallback(() => {
    loadedRef.current = null;
    setLoaded(null);
    setPlaying(false);
    planned.current = { ...planned.current, index: 0 };
    setIndex(0);
  }, []);

  const moveForward = useCallback(async () => {
    const l = loadedRef.current;
    const i = planned.current.index;
    if (!l || i >= l.moves.length || !attached()) return;
    await enqueue(l.moves[i]!, i + 1);
  }, [enqueue]);

  const moveBack = useCallback(async () => {
    const l = loadedRef.current;
    const i = planned.current.index;
    if (!l || i <= 0 || !attached()) return;
    await enqueue(invertMove(l.moves[i - 1]!), i - 1);
  }, [enqueue]);

  const goTo = useCallback(
    async (target: number) => {
      const l = loadedRef.current;
      if (!l) return;
      const to = Math.max(0, Math.min(l.moves.length, Math.round(target)));
      const from = planned.current.index;
      if (!attached() || Math.abs(to - from) > MAX_ANIMATED_JUMP) {
        setInstant(l.states[to]!, to);
        return;
      }
      let last: Promise<void> = Promise.resolve();
      for (let i = from; i < to; i++) last = enqueue(l.moves[i]!, i + 1);
      for (let i = from; i > to; i--) last = enqueue(invertMove(l.moves[i - 1]!), i - 1);
      await last;
    },
    [enqueue, setInstant],
  );

  const stepForward = useCallback(async () => {
    const l = loadedRef.current;
    if (!l) return;
    const i = planned.current.index;
    if (!attached()) return goTo(l.stepStarts[stepOf(l.stepStarts, i)] ?? 0);
    await goTo(l.stepStarts.find((s) => s > i) ?? l.moves.length);
  }, [goTo]);

  const stepBack = useCallback(async () => {
    const l = loadedRef.current;
    if (!l) return;
    const i = planned.current.index;
    // Detached: restart the current step. Otherwise: start of this step, or the previous one.
    if (!attached()) return goTo(l.stepStarts[stepOf(l.stepStarts, i)] ?? 0);
    const earlier = l.stepStarts.filter((s) => s < i);
    await goTo(earlier.length ? earlier[earlier.length - 1]! : 0);
  }, [goTo]);

  const play = useCallback(() => {
    const l = loadedRef.current;
    if (!l) return;
    if (planned.current.index >= l.moves.length || !attached()) void goTo(0);
    setPlaying(true);
  }, [goTo]);

  const pause = useCallback(() => setPlaying(false), []);

  const busy = busyCount > 0;
  const detached = !!loaded && loaded.states[index] !== facelets;

  // Auto-play: one move at a time, with a longer breath at each step boundary.
  useEffect(() => {
    if (!playing) return;
    if (!loaded || detached || index >= loaded.moves.length) {
      setPlaying(false);
      return;
    }
    if (busy) return;
    const boundary = index > 0 && loaded.stepStarts.includes(index);
    const t = window.setTimeout(() => void moveForward(), (boundary ? 800 : 120) / settings.speed);
    return () => window.clearTimeout(t);
  }, [playing, loaded, detached, index, busy, settings.speed, moveForward]);

  // --- shared links: #s=<facelets> or #p=<pattern> ------------------------------------------

  useEffect(() => {
    const applyHash = () => {
      const params = new URLSearchParams(window.location.hash.slice(1));
      const s = params.get('s');
      const p = params.get('p');
      if (!s && !p) return;
      if (s && isFaceletString(s) && validate(s).ok) {
        clearPattern();
        setFacelets(s);
      }
      if (p) {
        const pattern = decodeSharedPattern(p);
        if (pattern) {
          if (pattern.source !== 'builtin') patterns.save(pattern);
          loadPattern(pattern);
        }
      }
      try {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      } catch {
        // ignore
      }
    };
    applyHash();
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
  }, [setFacelets, loadPattern, clearPattern, patterns]);

  // --- derived -----------------------------------------------------------------------------

  const stepIndex = loaded ? stepOf(loaded.stepStarts, index) : 0;
  const player = useMemo<PlayerState>(
    () => ({
      pattern: loaded?.pattern ?? null,
      index,
      total: loaded?.moves.length ?? 0,
      stepIndex,
      stepStarts: loaded?.stepStarts ?? [],
      playing,
    }),
    [loaded, index, stepIndex, playing],
  );

  const focus = useMemo<PieceId[]>(() => {
    const stepFocus = loaded?.pattern.steps[stepIndex]?.focus;
    if (stepFocus?.length) return stepFocus;
    if (loaded?.pattern.focus.length) return loaded.pattern.focus;
    return pinned;
  }, [loaded, stepIndex, pinned]);

  const togglePin = useCallback(
    (piece: PieceId) => setPinned((ps) => (ps.includes(piece) ? ps.filter((x) => x !== piece) : [...ps, piece])),
    [],
  );

  const resetView = useCallback(() => viewRef.current?.resetView(), []);

  const value: CubeContextValue = {
    facelets,
    busy,
    turn,
    turns,
    setFacelets,
    undo,
    redo,
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
    skeleton,
    setSkeleton,
    focus,
    pinned,
    togglePin,
    highlightMove,
    setHighlightMove,
    player,
    loadPattern,
    clearPattern,
    moveForward,
    moveBack,
    stepForward,
    stepBack,
    goTo,
    play,
    pause,
    detached,
    viewRef,
    resetView,
  };

  return <CubeContext.Provider value={value}>{children}</CubeContext.Provider>;
}

export function useCube(): CubeContextValue {
  const ctx = useContext(CubeContext);
  if (!ctx) throw new Error('useCube() must be used inside <CubeProvider>.');
  return ctx;
}
