// i18next setup. One JSON file per area ("namespace") and one folder per language
// (en/, de/, sv/). English is the default and the fallback for any missing key.
// The teaching texts (stages, patterns, solver) live in src/shared/content/<lang>.json and
// follow the same language through setContentLanguage().
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { z } from 'zod';
import { registerContentLanguage, setContentLanguage } from '@shared/content/content';
import { loadStored, saveStored } from '../storage';

export const NAMESPACES = ['shell', 'panels', 'relay', 'help', 'score', 'keys'] as const;

/** Languages offered in the switcher, each labelled in its own language (never translated). */
export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'de', label: 'Deutsch' },
  { code: 'sv', label: 'Svenska' },
] as const;
export type Language = (typeof LANGUAGES)[number]['code'];
const CODES = LANGUAGES.map((l) => l.code) as [Language, ...Language[]];

const LANGUAGE_KEY = 'language.v1';

// Picked up by file name, so a language folder can be added (or still be half written) without
// touching this file. Missing keys fall back to English.
const files = import.meta.glob<Record<string, unknown>>('./*/*.json', { eager: true, import: 'default' });
const resources: Record<string, Record<string, Record<string, unknown>>> = {};
for (const [path, data] of Object.entries(files)) {
  const m = /^\.\/(\w+)\/(\w+)\.json$/.exec(path);
  if (!m) continue;
  (resources[m[1]!] ??= {})[m[2]!] = data;
}

const content = import.meta.glob<unknown>('../../shared/content/*.json', { eager: true, import: 'default' });
for (const [path, data] of Object.entries(content)) {
  const lang = /\/(\w+)\.json$/.exec(path)?.[1];
  if (lang && lang !== 'en') registerContentLanguage(lang, data);
}

/** The saved choice; a fresh browser gets English (no guessing from the browser language). */
const initial: Language = loadStored(LANGUAGE_KEY, z.enum(CODES), 'en');

function applyLanguage(lang: string) {
  setContentLanguage(lang);
  try {
    document.documentElement.lang = lang;
  } catch {
    // no DOM (tests)
  }
}
applyLanguage(initial);
// Registered before any component subscribes, so the teaching texts switch before React re-renders.
i18n.on('languageChanged', applyLanguage);

void i18n.use(initReactI18next).init({
  lng: initial,
  fallbackLng: 'en',
  supportedLngs: CODES,
  ns: [...NAMESPACES],
  defaultNS: 'shell',
  resources,
  interpolation: { escapeValue: false }, // React escapes already
  returnNull: false,
  initAsync: false,
});

/** Switch the whole app to `lang` and remember the choice. */
export function setLanguage(lang: Language) {
  saveStored(LANGUAGE_KEY, lang);
  applyLanguage(lang);
  void i18n.changeLanguage(lang);
}

export function currentLanguage(): Language {
  const l = i18n.resolvedLanguage ?? i18n.language;
  return (CODES as string[]).includes(l) ? (l as Language) : 'en';
}

export default i18n;
