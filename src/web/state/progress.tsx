// Learn mode progress, persisted in localStorage.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { z } from 'zod';
import { type Stage, StageSchema } from '@shared/patterns';
import { KEYS, loadStored, saveStored } from '../storage';
import type { ProgressApi } from './types';

type Done = Partial<Record<Stage, boolean>>;
const DoneSchema = z.partialRecord(StageSchema, z.boolean()) as unknown as z.ZodType<Done>;

const ProgressContext = createContext<ProgressApi | null>(null);

export function ProgressProvider({ children }: { children: ReactNode }) {
  const [done, setDoneMap] = useState<Done>(() => loadStored<Done>(KEYS.progress, DoneSchema, {}));

  useEffect(() => {
    saveStored(KEYS.progress, done);
  }, [done]);

  const setDone = useCallback((stage: Stage, value: boolean) => {
    setDoneMap((d) => ({ ...d, [stage]: value }));
  }, []);

  const api = useMemo<ProgressApi>(() => ({ done, setDone }), [done, setDone]);
  return <ProgressContext.Provider value={api}>{children}</ProgressContext.Provider>;
}

export function useProgress(): ProgressApi {
  const ctx = useContext(ProgressContext);
  if (!ctx) throw new Error('useProgress() must be used inside <ProgressProvider>.');
  return ctx;
}
