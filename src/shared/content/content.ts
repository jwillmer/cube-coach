// Typed access to the English teaching texts (en.json). All text the solver and the built-in
// library show lives in that file so another language is just another file.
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

export function stageContent(stage: Stage): StageContent {
  return stages[stage];
}

/** Name, description and step texts of a built-in pattern. Throws for an unknown id. */
export function patternText(id: string): PatternText {
  const t = patterns[id];
  if (!t) throw new Error(`No text for pattern "${id}".`);
  return t;
}

export function hasPatternText(id: string): boolean {
  return id in patterns;
}

/** One plain sentence for a move family in the notation legend. */
export function notationText(key: NotationKey): string {
  return en.notation[key];
}

export const NOTATION_KEYS = Object.keys(en.notation) as NotationKey[];

/** "front", "right", … for a side letter. */
export function sideName(side: SideKey): string {
  return en.sides[side];
}

/** A solver step text with {name} placeholders filled from `params` ({start}/{last} are kept). */
export function solverText(
  key: SolverTextKey,
  params: Record<string, string | number> = {},
): { title: string; explain: string } {
  const fill = (s: string) =>
    s.replace(/\{(\w+)\}/g, (all, name: string) => (name in params ? String(params[name]) : all));
  const t = en.solver[key];
  return { title: fill(t.title), explain: fill(t.explain) };
}
