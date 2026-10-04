// The two cubes on the page (the user's own and the example), their undo/redo histories, the
// animation queue, the step player and the mode. Every turn — free or from the player — goes
// through one queue so animations never overlap: animate on the 3D view first (only when that
// cube is the one on screen), then commit the new facelets.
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
import type { CubeViewHandle, ViewPreset } from '../cube3d/types';
import { KEYS, loadStored, saveStored } from '../storage';
import { usePatterns } from './patterns';
import { useSettings } from './settings';
import { trackIndex } from './track';
import type { CubeApi, CubeApiV2, CubeTarget, Mode, PlayerState } from './types';
import type { MineEvent } from './attempt';

/** Milliseconds per quarter turn at speed 1. Half turns take 1.5×. */
const BASE_MS = 600;
/** goTo animates when at most this many moves away, otherwise it jumps. */
const MAX_ANIMATED_JUMP = 6;

export const MODES: readonly Mode[] = ['mycube', 'patterns', 'learn']; // header order; My cube is home

export interface CubeExtras {
  /** A pattern is loaded but its cube no longer matches the player position ("you left the solution"). */
  detached: boolean;
  /** Cube the loaded pattern plays on (null = no pattern). May differ from `target`. */
  playerTarget: CubeTarget | null;
  /** Replace one cube instantly (clears that cube's history). */
  setCube(t: CubeTarget, f: Facelets): void;
  /** Wire to CubeView's onViewPresetChange so `viewPreset` follows manual orbits. */
  syncViewPreset(p: ViewPreset | null): void;
  /** Play the loaded pattern again from its start (instant jump + default view, then play). */
  replay(): void;
  /** Ref the page passes to <CubeView>. */
  viewRef: RefObject<CubeViewHandle | null>;
  resetView(): void;
  /**
   * Paint preview: while set, the 3D view shows this string instead of My cube (only when My
   * cube is on screen). Characters other than U R F D L B draw as grey "unknown" stickers.
   * Free turns, undo and redo are ignored meanwhile. Never persisted; null ends the preview.
   */
  preview: string | null;
  setPreview(f: string | null): void;
  /** Moves made on the cube on screen since it was last replaced; `index` = how many are done (the rest can be redone). */
  history: { moves: string[]; index: number };
  /** Undo/redo to history position `i` (animated if close, instant if far). */
  goToHistory(i: number): Promise<void>;
  /** Hear what happens to My cube (turns, undo/redo, replaced, played by the player). Returns unsubscribe. */
  onMineEvent(fn: (e: MineEvent) => void): () => void;
}

export type CubeContextValue = CubeApi & CubeApiV2 & CubeExtras;

/** The view's handle gains setView in v0.2 (cube3d agent); optional until then. */
type HandleV2 = CubeViewHandle & { setView?: (p: ViewPreset) => void };

interface Loaded {
  pattern: Pattern;
  on: CubeTarget;
  moves: string[];
  stepStarts: number[];
  /** states[i] = the cube after the first i pattern moves (states[0] = start). */
  states: Facelets[];
}

type Cubes = Record<CubeTarget, Facelets>;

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

/** A link that opens the page with this cube position (as the user's cube). */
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

function prepare(pattern: Pattern, on: CubeTarget, start: Facelets): Loaded | null {
  try {
    const stepStarts: number[] = [];
    let n = 0;
    for (const step of pattern.steps) {
      stepStarts.push(n);
      n += parseMoves(step.moves).length;
    }
    const moves = patternMoves(pattern);
    const states = [start];
    for (const m of moves) states.push(applyMoves(states[states.length - 1]!, [m]));
    return { pattern, on, moves, stepStarts, states };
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

const FaceletsField = z.string().refine(isFaceletString);
const ModeField = z.enum(['learn', 'patterns', 'mycube']);
const TargetField = z.enum(['example', 'mine']);

const STORE_KEY = 'cube.v2';
const StoredCube = z.object({
  mine: FaceletsField,
  example: FaceletsField,
  skeleton: z.boolean(),
  pinned: z.array(z.enum(PIECES)),
  mode: ModeField,
  patternsTarget: TargetField,
  viewLocked: z.object({ learn: z.boolean(), patterns: z.boolean(), mycube: z.boolean() }),
});
type StoredCube = z.infer<typeof StoredCube>;

const LegacyCube = z.object({
  facelets: FaceletsField,
  skeleton: z.boolean(),
  pinned: z.array(z.enum(PIECES)),
});

const DEFAULT_LOCK: StoredCube['viewLocked'] = { learn: false, patterns: false, mycube: true };

function loadInitial(): StoredCube {
  const v2 = loadStored<StoredCube | null>(STORE_KEY, StoredCube, null);
  if (v2) return v2;
  // v0.1 had one cube: it was the user's, so it becomes "My cube".
  const v1 = loadStored(KEYS.cube, LegacyCube, null);
  return {
    mine: v1?.facelets ?? SOLVED,
    example: SOLVED,
    skeleton: v1?.skeleton ?? false,
    pinned: v1?.pinned ?? [],
    mode: 'mycube', // first visit: start straight away with your own cube
    patternsTarget: 'example',
    viewLocked: DEFAULT_LOCK,
  };
}

const targetFor = (m: Mode, patternsTarget: CubeTarget): CubeTarget =>
  m === 'learn' ? 'example' : m === 'mycube' ? 'mine' : patternsTarget;

const CubeContext = createContext<CubeContextValue | null>(null);

export function CubeProvider({ children }: { children: ReactNode }) {
  const { settings, update: updateSettings } = useSettings();
  const patterns = usePatterns();

  const initial = useMemo(loadInitial, []);
  const initialTarget = targetFor(initial.mode, initial.patternsTarget);

  const [cubes, setCubes] = useState<Cubes>({ mine: initial.mine, example: initial.example });
  const [mode, setModeState] = useState<Mode>(initial.mode);
  const [target, setTargetState] = useState<CubeTarget>(initialTarget);
  const [patternsTarget, setPatternsTarget] = useState<CubeTarget>(initial.patternsTarget);
  const [viewLockedByMode, setViewLockedByMode] = useState(initial.viewLocked);
  const [viewPreset, setViewPresetState] = useState<ViewPreset | null>('front-right');
  const viewPresetRef = useRef<ViewPreset | null>('front-right');
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [playing, setPlaying] = useState(false);
  const [busyCount, setBusyCount] = useState(0);
  const [skeleton, setSkeleton] = useState(initial.skeleton);
  const [pinned, setPinned] = useState<PieceId[]>(initial.pinned);
  const [highlightMove, setHighlightMove] = useState<string | null>(null);
  const [histVersion, setHistVersion] = useState(0);
  const [preview, setPreviewState] = useState<string | null>(null);
  const previewRef = useRef<string | null>(null);
  const setPreview = useCallback((f: string | null) => {
    previewRef.current = f;
    setPreviewState(f);
  }, []);

  const viewRef = useRef<CubeViewHandle | null>(null);
  /** Where the cubes will be once every queued animation has finished. */
  const planned = useRef<{ cubes: Cubes; index: number }>({ cubes: { mine: initial.mine, example: initial.example }, index: 0 });
  const queue = useRef<Promise<void>>(Promise.resolve());
  const generation = useRef(0);
  const history = useRef<Record<CubeTarget, { past: string[]; future: string[] }>>({
    mine: { past: [], future: [] },
    example: { past: [], future: [] },
  });
  const loadedRef = useRef<Loaded | null>(null);
  const targetRef = useRef<CubeTarget>(initialTarget);
  const modeRef = useRef<Mode>(initial.mode);
  const patternsTargetRef = useRef<CubeTarget>(initial.patternsTarget);
  const speedRef = useRef(settings.speed);
  speedRef.current = settings.speed;

  const bumpHistory = () => setHistVersion((v) => v + 1);

  const mineListeners = useRef(new Set<(e: MineEvent) => void>());
  /** Tell listeners what happened to My cube; `solved` is where the cube is going to end up. */
  const emitMine = (kind: 'moves' | 'help', delta: number) => {
    const e: MineEvent = { kind, delta, solved: planned.current.cubes.mine === SOLVED };
    for (const fn of mineListeners.current) fn(e);
  };
  const onMineEvent = useCallback((fn: (e: MineEvent) => void) => {
    mineListeners.current.add(fn);
    return () => void mineListeners.current.delete(fn);
  }, []);

  useEffect(() => {
    saveStored(STORE_KEY, {
      mine: cubes.mine,
      example: cubes.example,
      skeleton,
      pinned,
      mode,
      patternsTarget,
      viewLocked: viewLockedByMode,
    } satisfies StoredCube);
  }, [cubes, skeleton, pinned, mode, patternsTarget, viewLockedByMode]);

  const durationFor = (move: string) => (BASE_MS / speedRef.current) * (move.includes('2') ? 1.5 : 1);

  /** Queue one move on cube `key`; `nextIndex` is the player index once it has been applied. */
  const enqueue = useCallback((key: CubeTarget, move: string, nextIndex: number): Promise<void> => {
    const gen = generation.current;
    const next = applyMoves(planned.current.cubes[key], [move]);
    planned.current = { cubes: { ...planned.current.cubes, [key]: next }, index: nextIndex };
    setBusyCount((b) => b + 1);
    const run = queue.current.then(async () => {
      try {
        if (gen !== generation.current) return;
        if (key === targetRef.current) {
          try {
            await viewRef.current?.animateMove(move, durationFor(move));
          } catch {
            // A failed animation must not lose the move: commit it anyway.
          }
        }
        if (gen !== generation.current) return;
        flushSync(() => {
          setCubes((c) => ({ ...c, [key]: next }));
          setIndex(nextIndex);
        });
      } finally {
        setBusyCount((b) => b - 1);
      }
    });
    queue.current = run.catch(() => undefined);
    return run;
  }, []);

  /** Skip every queued animation: commit where the cubes were going to end up anyway. */
  const flush = useCallback(() => {
    generation.current++;
    queue.current = Promise.resolve();
    setCubes(planned.current.cubes);
    setIndex(planned.current.index);
  }, []);

  /** Jump one cube without animation. */
  const setInstant = useCallback(
    (key: CubeTarget, f: Facelets, idx: number) => {
      flush();
      planned.current = { cubes: { ...planned.current.cubes, [key]: f }, index: idx };
      setCubes(planned.current.cubes);
      setIndex(idx);
    },
    [flush],
  );

  const clearHistory = (key: CubeTarget) => {
    history.current[key] = { past: [], future: [] };
    bumpHistory();
  };

  const attached = () => {
    const l = loadedRef.current;
    const p = planned.current;
    return !!l && l.states[p.index] === p.cubes[l.on];
  };

  /**
   * Player index after a free move on `key`: the nearest pattern position the cube now shows
   * (next move, undo, U2 for "U U", back from a detour), otherwise unchanged (= detached).
   */
  const indexAfterFreeMove = (key: CubeTarget, move: string): number => {
    const l = loadedRef.current;
    const { cubes: c, index: i } = planned.current;
    if (!l || l.on !== key) return i;
    return trackIndex(l.states, i, applyMoves(c[key], [move]));
  };

  const freeMove = useCallback(
    (key: CubeTarget, move: string) => enqueue(key, move, indexAfterFreeMove(key, move)),
    [enqueue],
  );

  const turns = useCallback(
    async (moves: string[] | string) => {
      if (previewRef.current !== null) return; // painting: the view shows the preview
      const tokens = typeof moves === 'string' ? parseMoves(moves) : moves.flatMap((m) => parseMoves(m));
      if (!tokens.length) return;
      const key = targetRef.current;
      const h = history.current[key];
      setPlaying(false);
      let last: Promise<void> = Promise.resolve();
      for (const t of tokens) {
        h.past.push(t);
        last = freeMove(key, t);
      }
      h.future = [];
      bumpHistory();
      if (key === 'mine') emitMine('moves', tokens.length);
      await last;
    },
    [freeMove],
  );

  const turn = useCallback((move: string) => turns(move), [turns]);

  const undo = useCallback(async () => {
    if (previewRef.current !== null) return;
    const key = targetRef.current;
    const h = history.current[key];
    const move = h.past.pop();
    if (!move) return;
    h.future.push(move);
    bumpHistory();
    setPlaying(false);
    const done = freeMove(key, invertMove(move));
    if (key === 'mine') emitMine('moves', -1);
    await done;
  }, [freeMove]);

  const redo = useCallback(async () => {
    if (previewRef.current !== null) return;
    const key = targetRef.current;
    const h = history.current[key];
    const move = h.future.pop();
    if (!move) return;
    h.past.push(move);
    bumpHistory();
    setPlaying(false);
    const done = freeMove(key, move);
    if (key === 'mine') emitMine('moves', 1);
    await done;
  }, [freeMove]);

  /** Undo or redo several moves at once: to history position `to` (0 = as replaced). */
  const goToHistory = useCallback(
    async (to0: number) => {
      if (previewRef.current !== null) return;
      const key = targetRef.current;
      const h = history.current[key];
      const all = [...h.past, ...[...h.future].reverse()];
      const from = h.past.length;
      const to = Math.max(0, Math.min(all.length, Math.round(to0)));
      if (to === from) return;
      const seq = to < from ? all.slice(to, from).reverse().map(invertMove) : all.slice(from, to);
      history.current[key] = { past: all.slice(0, to), future: all.slice(to).reverse() };
      bumpHistory();
      setPlaying(false);
      let last: Promise<void> = Promise.resolve();
      if (seq.length <= MAX_ANIMATED_JUMP) {
        for (const m of seq) last = freeMove(key, m);
      } else {
        flush();
        const f = applyMoves(planned.current.cubes[key], seq);
        const l = loadedRef.current;
        setInstant(key, f, l && l.on === key ? trackIndex(l.states, planned.current.index, f) : planned.current.index);
      }
      if (key === 'mine') emitMine('moves', to - from);
      await last;
    },
    [freeMove, flush, setInstant],
  );

  const setCube = useCallback(
    (key: CubeTarget, f: Facelets) => {
      setPlaying(false);
      setInstant(key, f, planned.current.index);
      clearHistory(key);
      if (key === 'mine') for (const fn of mineListeners.current) fn({ kind: 'set', solved: f === SOLVED });
    },
    [setInstant],
  );

  const setFacelets = useCallback((f: Facelets) => setCube(targetRef.current, f), [setCube]);

  // --- mode and target ---------------------------------------------------------------------

  const setTarget = useCallback(
    (t: CubeTarget) => {
      if (modeRef.current === 'patterns') {
        patternsTargetRef.current = t;
        setPatternsTarget(t);
      }
      if (t === targetRef.current) return;
      setPlaying(false);
      flush();
      targetRef.current = t;
      setTargetState(t);
      setHighlightMove(null);
    },
    [flush],
  );

  const setMode = useCallback(
    (m: Mode) => {
      modeRef.current = m;
      setModeState(m);
      setTarget(targetFor(m, patternsTargetRef.current));
    },
    [setTarget],
  );

  // --- player ------------------------------------------------------------------------------

  const loadPattern = useCallback(
    (p: Pattern, opts?: { on?: CubeTarget; preTurn?: string }) => {
      const on = opts?.on ?? 'example';
      setPlaying(false);
      if (on === 'example') {
        let start: Facelets;
        try {
          start = patternStart(p);
        } catch {
          return;
        }
        const l = prepare(p, on, start);
        if (!l) return;
        loadedRef.current = l;
        setLoaded(l);
        setInstant('example', start, 0);
        clearHistory('example');
        return;
      }
      // On the user's cube: start from it as it is (after the optional pre-turn).
      flush();
      const pre = opts?.preTurn ? parseMoves(opts.preTurn) : [];
      const start = applyMoves(planned.current.cubes.mine, pre);
      const l = prepare(p, on, start);
      if (!l) return;
      loadedRef.current = l;
      setLoaded(l);
      planned.current = { ...planned.current, index: 0 };
      setIndex(0);
      if (pre.length) {
        const h = history.current.mine;
        for (const m of pre) {
          h.past.push(m);
          void enqueue('mine', m, 0);
        }
        h.future = [];
        bumpHistory();
      }
      emitMine('help', pre.length);
    },
    [setInstant, flush, enqueue],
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
    const done = enqueue(l.on, l.moves[i]!, i + 1);
    if (l.on === 'mine') emitMine('help', 1);
    await done;
  }, [enqueue]);

  const moveBack = useCallback(async () => {
    const l = loadedRef.current;
    const i = planned.current.index;
    if (!l || i <= 0 || !attached()) return;
    const done = enqueue(l.on, invertMove(l.moves[i - 1]!), i - 1);
    if (l.on === 'mine') emitMine('help', -1);
    await done;
  }, [enqueue]);

  const goTo = useCallback(
    async (to0: number) => {
      const l = loadedRef.current;
      if (!l) return;
      const to = Math.max(0, Math.min(l.moves.length, Math.round(to0)));
      const from = planned.current.index;
      if (!attached() || Math.abs(to - from) > MAX_ANIMATED_JUMP) {
        setInstant(l.on, l.states[to]!, to);
        if (l.on === 'mine') emitMine('help', to - from);
        return;
      }
      let last: Promise<void> = Promise.resolve();
      for (let i = from; i < to; i++) last = enqueue(l.on, l.moves[i]!, i + 1);
      for (let i = from; i > to; i--) last = enqueue(l.on, invertMove(l.moves[i - 1]!), i - 1);
      if (l.on === 'mine') emitMine('help', to - from);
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
    if (planned.current.index >= l.moves.length || !attached()) return replayRef.current();
    setPlaying(true);
  }, []);

  const pause = useCallback(() => setPlaying(false), []);

  const busy = busyCount > 0;
  const detached = !!loaded && loaded.states[index] !== cubes[loaded.on];

  // Auto-play: one move at a time, with a longer breath at each step boundary.
  useEffect(() => {
    if (!playing) return;
    if (!loaded || detached || index >= loaded.moves.length) {
      setPlaying(false);
      return;
    }
    if (busy) return;
    const boundary = index > 0 && loaded.stepStarts.includes(index);
    const t = window.setTimeout(() => void moveForward(), (boundary ? 1600 : 240) / settings.speed);
    return () => window.clearTimeout(t);
  }, [playing, loaded, detached, index, busy, settings.speed, moveForward]);

  // --- view --------------------------------------------------------------------------------

  const setViewLocked = useCallback((on: boolean) => {
    setViewLockedByMode((v) => ({ ...v, [modeRef.current]: on }));
  }, []);

  /** The view reports where the camera is: a preset, or null once the user orbits away. */
  const syncViewPreset = useCallback((p: ViewPreset | null) => {
    viewPresetRef.current = p;
    setViewPresetState(p);
  }, []);

  const setViewPreset = useCallback((p: ViewPreset) => {
    // A new preset reaches the view through its `viewPreset` prop; the same one again re-aims it.
    if (viewPresetRef.current === p) (viewRef.current as HandleV2 | null)?.setView?.(p);
    syncViewPreset(p);
  }, [syncViewPreset]);

  const resetView = useCallback(() => viewRef.current?.resetView(), []);

  /**
   * Play the loaded pattern again from its start: jump there instantly (no rewinding animation),
   * aim the camera at the default view, give the eye a moment, then play.
   */
  const replayRef = useRef<() => void>(() => undefined);
  replayRef.current = () => {
    const l = loadedRef.current;
    if (!l) return;
    setPlaying(false);
    const back = planned.current.index;
    setInstant(l.on, l.states[0]!, 0);
    if (l.on === 'mine') emitMine('help', -back);
    if (modeRef.current !== 'mycube') setViewPreset('front-right');
    window.setTimeout(() => {
      if (loadedRef.current === l && planned.current.index === 0) setPlaying(true);
    }, 600);
  };
  const replay = useCallback(() => replayRef.current(), []);

  // --- shared links: #s=<facelets> (my cube), #p=<pattern> (patterns, example cube) and
  // #link=<code> (pair this page with an AI that uses that link code; may be combined) ---------

  useEffect(() => {
    const applyHash = () => {
      const params = new URLSearchParams(window.location.hash.slice(1));
      const s = params.get('s');
      const p = params.get('p');
      const link = params.get('link');
      if (!s && !p && !link) return;
      if (link && /^[a-z0-9-]{6,32}$/.test(link)) updateSettings({ linkCode: link });
      if (s && isFaceletString(s) && validate(s).ok) {
        if (loadedRef.current?.on === 'mine') clearPattern();
        setCube('mine', s);
        setMode('mycube');
      }
      if (p) {
        const pattern = decodeSharedPattern(p);
        if (pattern) {
          if (pattern.source !== 'builtin') patterns.save(pattern);
          setMode('patterns');
          setTarget('example');
          loadPattern(pattern, { on: 'example' });
        }
      }
      try {
        window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
      } catch {
        // ignore
      }
    };
    applyHash();
    window.addEventListener('hashchange', applyHash);
    return () => window.removeEventListener('hashchange', applyHash);
  }, [setCube, setMode, setTarget, loadPattern, clearPattern, patterns, updateSettings]);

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

  // A pattern's focus only applies while its own cube is on screen.
  const showsPattern = !!loaded && loaded.on === target;
  const focus = useMemo<PieceId[]>(() => {
    if (showsPattern) {
      const stepFocus = loaded?.pattern.steps[stepIndex]?.focus;
      if (stepFocus?.length) return stepFocus;
      if (loaded?.pattern.focus.length) return loaded.pattern.focus;
    }
    return pinned;
  }, [showsPattern, loaded, stepIndex, pinned]);

  const togglePin = useCallback(
    (piece: PieceId) => setPinned((ps) => (ps.includes(piece) ? ps.filter((x) => x !== piece) : [...ps, piece])),
    [],
  );

  const h = history.current[target];
  const historyView = useMemo(
    () => ({ moves: [...h.past, ...[...h.future].reverse()], index: h.past.length }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [h, histVersion, h.past.length, h.future.length],
  );
  const value: CubeContextValue = {
    facelets: preview !== null && target === 'mine' ? preview : cubes[target],
    busy,
    turn,
    turns,
    setFacelets,
    undo,
    redo,
    canUndo: h.past.length > 0,
    canRedo: h.future.length > 0,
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
    // v0.2
    mode,
    setMode,
    target,
    setTarget,
    mine: cubes.mine,
    example: cubes.example,
    viewLocked: viewLockedByMode[mode],
    setViewLocked,
    viewPreset,
    setViewPreset,
    // extras
    detached,
    playerTarget: loaded?.on ?? null,
    setCube,
    syncViewPreset,
    viewRef,
    resetView,
    replay,
    preview,
    setPreview,
    history: historyView,
    goToHistory,
    onMineEvent,
  };

  return <CubeContext.Provider value={value}>{children}</CubeContext.Provider>;
}

export function useCube(): CubeContextValue {
  const ctx = useContext(CubeContext);
  if (!ctx) throw new Error('useCube() must be used inside <CubeProvider>.');
  return ctx;
}
