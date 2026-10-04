// "What's wrong with your cube?": the parts of the beginner's method a beginner works on, and per
// part the symptoms they can see. Each symptom finds its patterns in the pattern library by
// stage and by words in the pattern id, so new built-in patterns show up without changes here.
import type { PieceId } from '@shared/cube';
import { BUILTIN_PATTERNS, type Pattern, type Stage } from '@shared/patterns';
import type { ThumbView } from './CubeThumb';

export type PartId = 'cross' | 'corners' | 'middle' | 'top-cross' | 'top-edges' | 'top-corners';

export interface Symptom {
  id: string;
  stages: Stage[];
  /** A pattern matches when its id contains any of these words (none = every pattern of the stages). */
  keywords?: string[];
  /** Ids that must not match (keeps two symptoms of one part apart). */
  exclude?: string[];
}

export interface Part {
  id: PartId;
  /** Picture: a solved cube with these pieces lit, seen from above or below. */
  pieces: PieceId[];
  /** Light only the pieces' stickers on their first-named face (e.g. just the top of the top edges). */
  firstFaceOnly?: boolean;
  view: ThumbView;
  symptoms: Symptom[];
}

export const PARTS: Part[] = [
  {
    id: 'cross',
    pieces: ['DF', 'DR', 'DB', 'DL'],
    view: 'bottom',
    symptoms: [
      { id: 'start', stages: ['cross'], keywords: ['daisy'] },
      { id: 'middleLayer', stages: ['cross'], keywords: ['side', 'middle'] },
      { id: 'bottomWrong', stages: ['cross'], keywords: ['bottom'] },
      { id: 'flipped', stages: ['cross', 'next'], keywords: ['flip'] },
      { id: 'onTop', stages: ['next', 'cross'], keywords: ['edge-top', 'top'], exclude: ['daisy'] },
    ],
  },
  {
    id: 'corners',
    pieces: ['DRF', 'DFL', 'DLB', 'DBR'],
    view: 'bottom',
    symptoms: [
      { id: 'above', stages: ['corners'], keywords: ['right', 'front', 'up'] },
      { id: 'stuck', stages: ['corners'], keywords: ['stuck', 'wrong'] },
      { id: 'twisted', stages: ['corners'], keywords: ['twist', 'stuck'] },
    ],
  },
  {
    id: 'middle',
    pieces: ['FR', 'FL', 'BR', 'BL'],
    view: 'top',
    symptoms: [
      { id: 'onTop', stages: ['middle'], keywords: ['right', 'left'] },
      { id: 'stuck', stages: ['middle'], keywords: ['stuck', 'wrong', 'flip'] },
    ],
  },
  {
    id: 'top-cross',
    pieces: ['UF', 'UR', 'UB', 'UL'],
    firstFaceOnly: true,
    view: 'top',
    symptoms: [
      { id: 'dot', stages: ['ll-cross'], keywords: ['dot'] },
      { id: 'l', stages: ['ll-cross'], keywords: ['-l'], exclude: ['line'] },
      { id: 'line', stages: ['ll-cross'], keywords: ['line'] },
    ],
  },
  {
    id: 'top-edges',
    pieces: ['UF', 'UR', 'UB', 'UL'],
    view: 'top',
    symptoms: [
      { id: 'adjacent', stages: ['ll-edges'], keywords: ['adjacent'] },
      { id: 'opposite', stages: ['ll-edges'], keywords: ['opposite'] },
    ],
  },
  {
    id: 'top-corners',
    pieces: ['UFR', 'URB', 'UBL', 'ULF'],
    view: 'top',
    symptoms: [
      { id: 'oneInPlace', stages: ['ll-corners-position'], keywords: ['one'], exclude: ['none'] },
      { id: 'noneInPlace', stages: ['ll-corners-position'], keywords: ['none'] },
      { id: 'twisted', stages: ['ll-corners-twist'] },
    ],
  },
];

/** Patterns for a symptom, best first; falls back to every pattern of its first stage. */
export function symptomPatterns(s: Symptom, all: Pattern[] = BUILTIN_PATTERNS): Pattern[] {
  const inStage = (p: Pattern) => s.stages.includes(p.stage);
  const excluded = (p: Pattern) => !!s.exclude?.some((w) => p.id.includes(w));
  const out: Pattern[] = [];
  if (s.keywords?.length) {
    // Keyword order is priority order.
    for (const w of s.keywords) {
      for (const st of s.stages) {
        for (const p of all) {
          const tail = p.id.slice(p.id.indexOf('/') + 1);
          if (p.stage === st && tail.includes(w) && !excluded(p) && !out.includes(p)) out.push(p);
        }
      }
    }
  } else {
    for (const st of s.stages) out.push(...all.filter((p) => p.stage === st && !excluded(p)));
  }
  if (out.length === 0) return all.filter((p) => p.stage === s.stages[0] && inStage(p));
  return out;
}
