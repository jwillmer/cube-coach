// AI patterns and the user's own patterns, persisted in localStorage.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { z } from 'zod';
import { type Pattern, PatternSchema, verifyPattern } from '@shared/patterns';
import i18n from '../i18n';
import { KEYS, loadStored, saveStored } from '../storage';
import type { PatternsApi } from './types';

interface Stored {
  ai: Pattern[];
  mine: Pattern[];
}

// Each pattern is validated on its own so one broken entry does not wipe the rest.
const StoredSchema = z
  .object({ ai: z.array(z.unknown()), mine: z.array(z.unknown()) })
  .transform(
    (s): Stored => ({
      ai: s.ai.flatMap((p) => {
        const r = PatternSchema.safeParse(p);
        return r.success ? [r.data] : [];
      }),
      mine: s.mine.flatMap((p) => {
        const r = PatternSchema.safeParse(p);
        return r.success ? [r.data] : [];
      }),
    }),
  );

/** Built-in patterns are never stored; anything else that is not "ai" counts as the user's own. */
function bucket(p: Pattern): keyof Stored {
  return p.source === 'ai' ? 'ai' : 'mine';
}

function upsert(list: Pattern[], p: Pattern): Pattern[] {
  const i = list.findIndex((x) => x.id === p.id);
  if (i < 0) return [...list, p];
  const next = list.slice();
  next[i] = p;
  return next;
}

const PatternsContext = createContext<PatternsApi | null>(null);

export function PatternsProvider({ children }: { children: ReactNode }) {
  const [stored, setStored] = useState<Stored>(() =>
    loadStored<Stored>(KEYS.patterns, StoredSchema as unknown as z.ZodType<Stored>, { ai: [], mine: [] }),
  );

  useEffect(() => {
    saveStored(KEYS.patterns, stored);
  }, [stored]);

  const save = useCallback((p: Pattern) => {
    const pattern: Pattern = p.source === 'builtin' ? { ...p, source: 'mine' } : p;
    setStored((s) => {
      const b = bucket(pattern);
      return { ...s, [b]: upsert(s[b], pattern) };
    });
  }, []);

  const remove = useCallback((id: string) => {
    setStored((s) => ({ ai: s.ai.filter((p) => p.id !== id), mine: s.mine.filter((p) => p.id !== id) }));
  }, []);

  const exportJson = useCallback(
    () => JSON.stringify({ app: 'cube-coach', version: 1, patterns: [...stored.ai, ...stored.mine] }, null, 2),
    [stored],
  );

  const importJson = useCallback((json: string) => {
    const errors: string[] = [];
    let data: unknown;
    try {
      data = JSON.parse(json);
    } catch {
      return { added: 0, errors: [i18n.t('import.notJson', { ns: 'shell' })] };
    }
    const list = Array.isArray(data)
      ? data
      : data && typeof data === 'object' && Array.isArray((data as { patterns?: unknown }).patterns)
        ? (data as { patterns: unknown[] }).patterns
        : null;
    if (!list) return { added: 0, errors: [i18n.t('import.noPatterns', { ns: 'shell' })] };

    const good: Pattern[] = [];
    list.forEach((raw, i) => {
      const parsed = PatternSchema.safeParse(raw);
      const label =
        raw && typeof raw === 'object' && typeof (raw as { name?: unknown }).name === 'string'
          ? (raw as { name: string }).name
          : `#${i + 1}`;
      if (!parsed.success) {
        errors.push(i18n.t('import.badFormat', { ns: 'shell', name: label, reason: parsed.error.issues[0]?.message ?? '' }));
        return;
      }
      const v = verifyPattern(parsed.data);
      if (!v.ok) {
        errors.push(i18n.t('import.notVerified', { ns: 'shell', name: label, reason: v.message }));
        return;
      }
      good.push(parsed.data.source === 'builtin' ? { ...parsed.data, source: 'mine' } : parsed.data);
    });
    if (good.length) {
      setStored((s) => {
        const next = { ...s };
        for (const p of good) next[bucket(p)] = upsert(next[bucket(p)], p);
        return next;
      });
    }
    return { added: good.length, errors };
  }, []);

  const api = useMemo<PatternsApi>(
    () => ({ ai: stored.ai, mine: stored.mine, save, remove, exportJson, importJson }),
    [stored, save, remove, exportJson, importJson],
  );
  return <PatternsContext.Provider value={api}>{children}</PatternsContext.Provider>;
}

export function usePatterns(): PatternsApi {
  const ctx = useContext(PatternsContext);
  if (!ctx) throw new Error('usePatterns() must be used inside <PatternsProvider>.');
  return ctx;
}
