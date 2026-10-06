// Typed access to the teaching texts. English (en.json) is built in and is the fallback for every
// single text; other languages (de.json, sv.json, …) are registered by the web app with
// registerContentLanguage() and chosen with setContentLanguage(). The server stays English, except
// teach_solution, which builds its pattern in the page language and switches back.
// Texts may contain {start} / {last} (colour names, resolved by the UI). Solver texts may also
// contain other {placeholders}, which `solverText` fills in.
import type { Stage } from '../patterns/schema';
import en from './en.json';

export interface StageContent {
  title: string;
  intro: string;
  algorithm?: string;
  nickname?: string;
  tips: string[];
  goal: string;
}

export interface PatternText {
  name: string;
  description: string;
  steps: { title: string; explain: string }[];
}

export type NotationKey = keyof typeof en.notation;
export type SolverTextKey = keyof typeof en.solver;
export type SideKey = keyof typeof en.sides;

const stages: Record<Stage, StageContent> = en.stages;
const patterns: Record<string, PatternText> = en.patterns;

// ---------- languages ----------

/** A translation file: same shape as en.json, but any part may be missing. */
type Loose = Record<string, unknown> | undefined;

const languages: Record<string, Loose> = {};
let active = 'en';

/** Make a translation of en.json available (unknown shapes are ignored text by text). */
export function registerContentLanguage(lang: string, data: unknown): void {
  if (lang === 'en') return;
  languages[lang] = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
}

/** Use `lang` from now on; unknown languages fall back to English. */
export function setContentLanguage(lang: string): void {
  active = lang in languages ? lang : 'en';
}

export function contentLanguage(): string {
  return active;
}

function obj(v: unknown): Loose {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined;
}

/** The active translation's object at `path`, or undefined (English is active, or it's missing). */
function local(...path: string[]): Loose {
  if (active === 'en') return undefined;
  let cur = languages[active];
  for (const p of path) cur = obj(cur?.[p]);
  return cur;
}

function str(v: unknown, fallback: string): string {
  return typeof v === 'string' && v.trim() ? v : fallback;
}

function list(v: unknown, fallback: string[]): string[] {
  const a = Array.isArray(v) ? v : [];
  return fallback.map((f, i) => str(a[i], f));
}

// ---------- accessors ----------

export function stageContent(stage: Stage): StageContent {
  const base = stages[stage];
  const l = local('stages', stage);
  if (!l) return base;
  return {
    title: str(l.title, base.title),
    intro: str(l.intro, base.intro),
    ...(base.algorithm !== undefined ? { algorithm: str(l.algorithm, base.algorithm) } : {}),
    ...(base.nickname !== undefined ? { nickname: str(l.nickname, base.nickname) } : {}),
    tips: list(l.tips, base.tips),
    goal: str(l.goal, base.goal),
  };
}

/** Name, description and step texts of a built-in pattern. Throws for an unknown id. */
export function patternText(id: string): PatternText {
  const base = patterns[id];
  if (!base) throw new Error(`No text for pattern "${id}".`);
  const l = local('patterns', id);
  if (!l) return base;
  const steps = Array.isArray(l.steps) ? l.steps : [];
  return {
    name: str(l.name, base.name),
    description: str(l.description, base.description),
    steps: base.steps.map((s, i) => {
      const ls = obj(steps[i]);
      return { title: str(ls?.title, s.title), explain: str(ls?.explain, s.explain) };
    }),
  };
}

export function hasPatternText(id: string): boolean {
  return id in patterns;
}

/** One plain sentence for a move family in the notation legend. */
export function notationText(key: NotationKey): string {
  return str(local('notation')?.[key], en.notation[key]);
}

export const NOTATION_KEYS = Object.keys(en.notation) as NotationKey[];

/** "front", "right", … for a side letter. */
export function sideName(side: SideKey): string {
  return str(local('sides')?.[side], en.sides[side]);
}

/** A solver step text with {name} placeholders filled from `params` ({start}/{last} are kept). */
export function solverText(
  key: SolverTextKey,
  params: Record<string, string | number> = {},
): { title: string; explain: string } {
  const fill = (s: string) =>
    s.replace(/\{(\w+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all));
  const t = en.solver[key];
  const l = local('solver', key);
  return { title: fill(str(l?.title, t.title)), explain: fill(str(l?.explain, t.explain)) };
}
