// Move counter, clock and records for solving My cube. Both displays are optional and off by
// default (beginners should not feel timed); attempts and records are kept quietly either way,
// in localStorage, so a reload neither loses an attempt in progress nor its records.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { z } from 'zod';
import { SOLVED } from '@shared/cube';
import { loadStored, saveStored } from '../storage';
import { type Attempt, type MineEvent, NO_RECORDS, type Records, type SolveResult, scoreStep } from './attempt';
import { useCube } from './cube';

const STORE_KEY = 'score.v1';

const NullableInt = z.number().int().nonnegative().nullable();
const Stored = z.object({
  showMoves: z.boolean(),
  showTimer: z.boolean(),
  records: z.object({ fewestMoves: NullableInt, fastestMs: NullableInt }),
  attempt: z.object({ startedAt: z.number().nullable(), moves: z.number().int().nonnegative(), helped: z.boolean() }).nullable(),
  last: z
    .object({ moves: z.number(), ms: z.number(), helped: z.boolean(), newFewest: z.boolean(), newFastest: z.boolean() })
    .nullable(),
});
type Stored = z.infer<typeof Stored>;

const DEFAULTS: Stored = { showMoves: false, showTimer: false, records: NO_RECORDS, attempt: null, last: null };

export interface ScoreContextValue {
  showMoves: boolean;
  showTimer: boolean;
  setShowMoves(on: boolean): void;
  setShowTimer(on: boolean): void;
  /** The attempt in progress on My cube (null when none). */
  attempt: Attempt | null;
  records: Records;
  /** The attempt that just ended in a solve; cleared as soon as My cube changes again. */
  last: SolveResult | null;
  clearRecords(): void;
}

const ScoreContext = createContext<ScoreContextValue | null>(null);

export function ScoreProvider({ children }: { children: ReactNode }) {
  const { onMineEvent, mine } = useCube();
  const [state, setState] = useState<Stored>(() => {
    const s = loadStored(STORE_KEY, Stored, DEFAULTS);
    // A cube that is solved (e.g. reset in another tab) has no attempt running.
    return mine === SOLVED ? { ...s, attempt: null } : { ...s, last: null };
  });
  const ref = useRef(state);

  const commit = useCallback((next: Stored) => {
    ref.current = next;
    setState(next);
    saveStored(STORE_KEY, next);
  }, []);

  useEffect(
    () =>
      onMineEvent((e: MineEvent) => {
        const cur = ref.current;
        const next = scoreStep(cur, e, Date.now());
        commit({ ...cur, attempt: next.attempt, records: next.records, last: next.result ?? null });
      }),
    [onMineEvent, commit],
  );

  const value: ScoreContextValue = {
    showMoves: state.showMoves,
    showTimer: state.showTimer,
    setShowMoves: (on) => commit({ ...ref.current, showMoves: on }),
    setShowTimer: (on) => commit({ ...ref.current, showTimer: on }),
    attempt: state.attempt,
    records: state.records,
    last: state.last,
    clearRecords: () => commit({ ...ref.current, records: NO_RECORDS }),
  };
  return <ScoreContext.Provider value={value}>{children}</ScoreContext.Provider>;
}

export function useScore(): ScoreContextValue {
  const ctx = useContext(ScoreContext);
  if (!ctx) throw new Error('useScore() must be used inside <ScoreProvider>.');
  return ctx;
}
