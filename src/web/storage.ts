// The one place the page touches localStorage. Every read and write is wrapped in try/catch
// (private windows, blocked storage, quota) and every load is zod-validated, so a broken or
// outdated entry falls back to the default instead of crashing the page.
import type { ZodType } from 'zod';

const PREFIX = 'cube-coach:';

/** Versioned keys: bump the version when the stored shape changes incompatibly. */
export const KEYS = {
  settings: 'settings.v1',
  cube: 'cube.v1',
  patterns: 'patterns.v1',
  progress: 'progress.v1',
} as const;

export function loadStored<T>(key: string, schema: ZodType<T>, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    if (raw === null) return fallback;
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : fallback;
  } catch {
    return fallback;
  }
}

/** Returns false if the browser refused to store (the page keeps working without it). */
export function saveStored(key: string, value: unknown): boolean {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeStored(key: string): void {
  try {
    window.localStorage.removeItem(PREFIX + key);
  } catch {
    // nothing to do
  }
}
