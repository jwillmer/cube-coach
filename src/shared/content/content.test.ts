import { describe, expect, it } from 'vitest';
import { STAGES } from '../patterns/schema';
import { BUILTIN_PATTERNS } from '../patterns/builtin';
import { NOTATION_KEYS, notationText, patternText, solverText, stageContent } from './content';
import en from './en.json';

describe('content', () => {
  it('every stage has its texts', () => {
    for (const s of STAGES) {
      const c = stageContent(s);
      expect(c.title.length, s).toBeGreaterThan(0);
      expect(c.intro.length, s).toBeGreaterThan(40);
      expect(c.goal, s).toMatch(/^Done when/);
      expect(c.tips.length, s).toBeGreaterThan(0);
    }
    for (const s of STAGES.slice(0, 7)) expect(stageContent(s).algorithm, s).toBeTruthy();
  });

  it('every built-in pattern has a text and no text is orphaned', () => {
    for (const p of BUILTIN_PATTERNS) expect(patternText(p.id).steps.length).toBe(p.steps.length);
    expect(Object.keys(en.patterns).sort()).toEqual(BUILTIN_PATTERNS.map((p) => p.id).sort());
    expect(() => patternText('nope')).toThrow();
  });

  it('notation covers the move families', () => {
    for (const k of ['U', 'D', 'L', 'R', 'F', 'B', 'prime', 'double', 'M', 'E', 'S', 'x', 'y', 'z'] as const) {
      expect(NOTATION_KEYS).toContain(k);
      expect(notationText(k).length).toBeGreaterThan(10);
    }
  });

  it('solver texts fill params but keep colour placeholders', () => {
    const t = solverText('corner-insert', { side: 'front', alg: "R U R' U'", times: 3 });
    expect(t.explain).toContain("R U R' U'");
    expect(t.explain).toContain('{start}');
    expect(t.explain).not.toContain('{side}');
  });

  it('only {start} and {last} placeholders in pattern and stage texts', () => {
    const json = JSON.stringify({ stages: en.stages, patterns: en.patterns });
    const names = new Set([...json.matchAll(/\{(\w+)\}/g)].map((m) => m[1]));
    expect([...names].sort()).toEqual(['last', 'start']);
  });
});
