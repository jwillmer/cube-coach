// Solve attempts and records on My cube, as pure functions (the provider in score.tsx feeds
// them the cube's events and keeps the result in localStorage).
//
// An attempt starts when My cube is replaced by an unsolved position (scrambled, copied in,
// shared link), its clock starts at the first turn after that, the counter is the net number
// of moves (undo subtracts) and it ends when the cube is solved. An attempt that used help
// ("Show me how", a pattern played on My cube) is finished like any other but never a record.

export interface Attempt {
  /** Wall-clock ms of the first turn; null until then. */
  startedAt: number | null;
  /** Net moves since the start (undo subtracts, never below 0). */
  moves: number;
  helped: boolean;
}

export interface Records {
  fewestMoves: number | null;
  fastestMs: number | null;
}

export interface SolveResult {
  moves: number;
  ms: number;
  helped: boolean;
  newFewest: boolean;
  newFastest: boolean;
}

/** What happened to My cube. `solved`: the cube is solved afterwards. */
export type MineEvent =
  | { kind: 'set'; solved: boolean }
  | { kind: 'moves'; delta: number; solved: boolean }
  | { kind: 'help'; delta: number; solved: boolean };

export interface ScoreState {
  attempt: Attempt | null;
  records: Records;
}

export const NO_RECORDS: Records = { fewestMoves: null, fastestMs: null };

/** Apply one event; `result` is set when it finished an attempt. */
export function scoreStep(s: ScoreState, e: MineEvent, now: number): ScoreState & { result?: SolveResult } {
  if (e.kind === 'set') {
    return { ...s, attempt: e.solved ? null : { startedAt: null, moves: 0, helped: false } };
  }
  const a = s.attempt;
  if (!a) return s;
  const attempt: Attempt = {
    startedAt: a.startedAt ?? (e.delta !== 0 ? now : null),
    moves: Math.max(0, a.moves + e.delta),
    helped: a.helped || e.kind === 'help',
  };
  if (!e.solved) return { ...s, attempt };
  return finish(s.records, attempt, now);
}

function finish(records: Records, a: Attempt, now: number): ScoreState & { result: SolveResult } {
  const ms = a.startedAt === null ? 0 : Math.max(0, now - a.startedAt);
  const eligible = !a.helped && a.moves > 0;
  const newFewest = eligible && (records.fewestMoves === null || a.moves < records.fewestMoves);
  const newFastest = eligible && ms > 0 && (records.fastestMs === null || ms < records.fastestMs);
  return {
    attempt: null,
    records: {
      fewestMoves: newFewest ? a.moves : records.fewestMoves,
      fastestMs: newFastest ? ms : records.fastestMs,
    },
    result: { moves: a.moves, ms, helped: a.helped, newFewest, newFastest },
  };
}

/** Elapsed time of an attempt at `now` (0 before the first turn). */
export function elapsed(a: Attempt | null, now: number): number {
  return a?.startedAt == null ? 0 : Math.max(0, now - a.startedAt);
}

/** 3:42, 12:05, 1:02:09. */
export function formatTime(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
