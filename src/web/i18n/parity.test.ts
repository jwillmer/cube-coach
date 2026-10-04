// Every translation must have exactly the English key paths and, per text, the same
// placeholders: {{interpolations}} (i18next) and {start}/{last}/{side}… (content texts).
// English, German and Swedish share the i18next plural forms (_one / _other), so plural keys
// must match exactly too. Run: npx vitest run src/web/i18n/parity.test.ts
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NAMESPACES } from './index';

const LANGS = ['de', 'sv'] as const;
const ROOT = join(__dirname, '..', '..', '..');
const I18N = join(ROOT, 'src', 'web', 'i18n');
const CONTENT = join(ROOT, 'src', 'shared', 'content');

/** key path → string value (arrays are indexed: tips.0, steps.1.title). */
function flatten(v: unknown, prefix = '', out = new Map<string, string>()): Map<string, string> {
  if (Array.isArray(v)) v.forEach((x, i) => flatten(x, prefix ? `${prefix}.${i}` : String(i), out));
  else if (v && typeof v === 'object')
    for (const [k, x] of Object.entries(v)) flatten(x, prefix ? `${prefix}.${k}` : k, out);
  else out.set(prefix, typeof v === 'string' ? v : JSON.stringify(v));
  return out;
}

function placeholders(s: string): string[] {
  const set = new Set<string>();
  for (const m of s.matchAll(/\{\{\s*([\w.]+)[^}]*\}\}/g)) set.add(`{{${m[1]}}}`);
  for (const m of s.replace(/\{\{[^}]*\}\}/g, '').matchAll(/\{(\w+)\}/g)) set.add(`{${m[1]}}`);
  return [...set].sort();
}

function compare(enFile: string, file: string): string[] {
  if (!existsSync(file)) return [`file missing: ${file}`];
  let tr: unknown;
  try {
    tr = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    return [`not valid JSON: ${file}: ${(e as Error).message}`];
  }
  const en = flatten(JSON.parse(readFileSync(enFile, 'utf8')));
  const other = flatten(tr);
  const problems: string[] = [];
  for (const k of en.keys()) if (!other.has(k)) problems.push(`missing key: ${k}`);
  for (const k of other.keys()) if (!en.has(k)) problems.push(`extra key:   ${k}`);
  for (const [k, v] of en) {
    const t = other.get(k);
    if (t === undefined) continue;
    const a = placeholders(v).join(' ');
    const b = placeholders(t).join(' ');
    if (a !== b) problems.push(`placeholders differ at ${k}: en [${a}] vs [${b}]`);
    if (!t.trim() && v.trim()) problems.push(`empty text: ${k}`);
  }
  return problems;
}

describe.each(LANGS)('translation parity: %s', (lang) => {
  it.each(NAMESPACES)(`${lang}/%s.json matches English`, (ns) => {
    const problems = compare(join(I18N, 'en', `${ns}.json`), join(I18N, lang, `${ns}.json`));
    expect(problems, `\n${lang}/${ns}.json:\n  ${problems.join('\n  ')}\n`).toEqual([]);
  });

  it(`content/${lang}.json matches content/en.json`, () => {
    const problems = compare(join(CONTENT, 'en.json'), join(CONTENT, `${lang}.json`));
    expect(problems, `\ncontent/${lang}.json:\n  ${problems.join('\n  ')}\n`).toEqual([]);
  });
});
