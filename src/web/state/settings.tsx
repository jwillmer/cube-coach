// Settings: colour scheme, animation speed, relay link code. Persisted in localStorage.
// The language itself is kept by i18n (src/web/i18n); here the default colour names follow it.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { z } from 'zod';
import { FACES, type Face } from '@shared/cube';
import i18n, { LANGUAGES } from '../i18n';
import { KEYS, loadStored, saveStored } from '../storage';
import { type Bindings, type KeymapChoice, type KeymapPreset, PRESET_BINDINGS } from '../shell/keymap';
import type { ColourScheme, Settings, SettingsApi } from './types';

type PresetId = Exclude<ColourScheme['preset'], 'custom'>;
type ColourKey =
  | 'white'
  | 'yellow'
  | 'green'
  | 'blue'
  | 'red'
  | 'orange'
  | 'purple'
  | 'pink';

const HEX: Record<ColourKey, string> = {
  white: '#f4f5f7',
  yellow: '#ffd23f',
  green: '#16a35a',
  blue: '#1f5fd1',
  red: '#d42d3c',
  orange: '#ff7a1a',
  purple: '#9b5de5',
  pink: '#ff5fa2',
};

/** Which colour sits on which face, per preset. The start colour is always on D (bottom). */
const PRESET_FACES: Record<PresetId, { faces: Record<Face, ColourKey>; body: string; neon?: true }> = {
  // Classic Western scheme held white-bottom (WCA orientation turned with z2).
  standard: {
    faces: { U: 'yellow', D: 'white', F: 'green', B: 'blue', R: 'orange', L: 'red' },
    body: '#16171c',
  },
  // Japanese scheme: white opposite blue, yellow opposite green.
  japanese: {
    faces: { U: 'blue', D: 'white', F: 'green', B: 'yellow', R: 'red', L: 'orange' },
    body: '#16171c',
  },
  // Black cube with neon stickers, no white and no red.
  neon: {
    faces: { U: 'purple', D: 'green', F: 'orange', B: 'pink', R: 'yellow', L: 'blue' },
    body: '#0a0a0c',
    neon: true,
  },
};

const NEON_HEX: Partial<Record<ColourKey, string>> = {
  green: '#39e75f',
  purple: '#a259ff',
  orange: '#ff8c1a',
  pink: '#ff4fb8',
  yellow: '#ffe14d',
  blue: '#2fa8ff',
};

export const PRESET_IDS: readonly PresetId[] = ['standard', 'japanese', 'neon'];

export function presetScheme(preset: PresetId): ColourScheme {
  const def = PRESET_FACES[preset];
  const colours = {} as Record<Face, string>;
  const names = {} as Record<Face, string>;
  for (const face of FACES) {
    const key = def.faces[face];
    colours[face] = (def.neon && NEON_HEX[key]) || HEX[key];
    names[face] = i18n.t(`colourNames.${key}`, { ns: 'shell' });
  }
  return { preset, colours, names, body: def.body, startFace: 'D' };
}

/**
 * Whole-cube rotation that brings `face` to the bottom, as old face → new face.
 * Rotating the scheme (instead of swapping two colours) keeps it a real, unmirrored cube.
 */
const TO_BOTTOM: Record<Face, Record<Face, Face>> = {
  D: { U: 'U', D: 'D', F: 'F', B: 'B', R: 'R', L: 'L' },
  U: { U: 'D', D: 'U', F: 'B', B: 'F', R: 'R', L: 'L' }, // x2
  F: { F: 'D', D: 'B', B: 'U', U: 'F', R: 'R', L: 'L' }, // x'
  B: { B: 'D', D: 'F', F: 'U', U: 'B', R: 'R', L: 'L' }, // x
  R: { R: 'D', D: 'L', L: 'U', U: 'R', F: 'F', B: 'B' }, // z
  L: { L: 'D', D: 'R', R: 'U', U: 'L', F: 'F', B: 'B' }, // z'
};

/** Re-map the scheme so the colour now on `face` becomes the start colour (on D). */
/** The palette colour a sticker colour comes from (custom colours have none). */
function colourKeyOf(hex: string): ColourKey | undefined {
  const h = hex.toLowerCase();
  const keys = Object.keys(HEX) as ColourKey[];
  return keys.find((k) => HEX[k] === h) ?? keys.find((k) => NEON_HEX[k] === h);
}

/**
 * Colour names the user never edited (they still read as the default name of their colour in
 * any language) are renamed into `lang`. Edited names stay as they are.
 */
export function namesForLanguage(scheme: ColourScheme, lang: string): ColourScheme {
  let names: Record<Face, string> | null = null;
  for (const face of FACES) {
    const key = colourKeyOf(scheme.colours[face]);
    if (!key) continue;
    const current = scheme.names[face].trim().toLowerCase();
    const isDefault = LANGUAGES.some(
      (l) => String(i18n.getResource(l.code, 'shell', `colourNames.${key}`) ?? '').toLowerCase() === current,
    );
    if (!isDefault) continue;
    const name = i18n.t(`colourNames.${key}`, { ns: 'shell', lng: lang });
    if (name !== scheme.names[face]) (names ??= { ...scheme.names })[face] = name;
  }
  return names ? { ...scheme, names } : scheme;
}

export function withStartFace(scheme: ColourScheme, face: Face): ColourScheme {
  const map = TO_BOTTOM[face];
  const colours = {} as Record<Face, string>;
  const names = {} as Record<Face, string>;
  for (const f of FACES) {
    colours[map[f]] = scheme.colours[f];
    names[map[f]] = scheme.names[f];
  }
  return { ...scheme, colours, names, startFace: 'D' };
}

const HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const toHex6 = (h: string) => {
  const v = h.toLowerCase();
  return v.length === 4 ? `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}` : v;
};
const isFace = (f: unknown): f is Face => typeof f === 'string' && (FACES as readonly string[]).includes(f);

/** A colour change sent by the user's AI (relay message `colours`). */
export interface ColoursPatch {
  preset?: unknown;
  colours?: unknown;
  names?: unknown;
  body?: unknown;
  startFace?: unknown;
}

/**
 * Apply an AI colour change: preset first, then colours, names, body and start face. Invalid
 * parts are skipped; returns null if the result would give two faces the same colour.
 * Names the AI sets are not default names, so a language switch keeps them (namesForLanguage).
 */
export function schemeFromPatch(current: ColourScheme, patch: ColoursPatch): ColourScheme | null {
  let scheme: ColourScheme =
    typeof patch.preset === 'string' && (PRESET_IDS as readonly string[]).includes(patch.preset)
      ? presetScheme(patch.preset as PresetId)
      : { ...current, colours: { ...current.colours }, names: { ...current.names } };
  const entries = (o: unknown) =>
    o && typeof o === 'object' ? (Object.entries(o) as [string, unknown][]).filter(([f]) => isFace(f)) as [Face, unknown][] : [];
  let changedColour = false;
  for (const [face, hex] of entries(patch.colours)) {
    if (typeof hex !== 'string' || !HEX_RE.test(hex)) continue;
    const v = toHex6(hex);
    if (scheme.colours[face].toLowerCase() !== v) changedColour = true;
    scheme.colours[face] = v;
  }
  if (changedColour) scheme.preset = 'custom';
  for (const [face, name] of entries(patch.names)) {
    if (typeof name !== 'string' || !name.trim()) continue;
    scheme.names[face] = name.trim().slice(0, 20);
  }
  if (typeof patch.body === 'string' && HEX_RE.test(patch.body)) scheme.body = toHex6(patch.body);
  if (isFace(patch.startFace) && patch.startFace !== 'D') scheme = withStartFace(scheme, patch.startFace);
  if (new Set(FACES.map((f) => scheme.colours[f].toLowerCase())).size !== FACES.length) return null;
  return scheme;
}

function randomLinkCode(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(8);
  try {
    crypto.getRandomValues(bytes);
  } catch {
    for (let i = 0; i < 8; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

const FaceRecord = z.object({ U: z.string(), R: z.string(), F: z.string(), D: z.string(), L: z.string(), B: z.string() });
const SettingsSchema = z.object({
  scheme: z.object({
    preset: z.enum(['standard', 'japanese', 'neon', 'custom']),
    colours: FaceRecord,
    names: FaceRecord,
    body: z.string(),
    startFace: z.enum(['U', 'R', 'F', 'D', 'L', 'B']),
  }),
  speed: z.number().min(0.25).max(3),
  linkCode: z.string().min(1).max(64),
});

function defaults(): Settings {
  return { scheme: presetScheme('standard'), speed: 1, linkCode: randomLinkCode() };
}

const SettingsContext = createContext<SettingsApi | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(() => {
    const loaded = loadStored<Settings | null>(KEYS.settings, SettingsSchema, null);
    return loaded ? { ...loaded, scheme: namesForLanguage(loaded.scheme, i18n.language) } : defaults();
  });

  // Language switch: default colour names follow, and texts depending on resolveText refresh.
  const [lang, setLang] = useState(i18n.language);
  useEffect(() => {
    const onChange = (l: string) => {
      setLang(l);
      setSettings((s) => {
        const scheme = namesForLanguage(s.scheme, l);
        return scheme === s.scheme ? s : { ...s, scheme };
      });
    };
    i18n.on('languageChanged', onChange);
    return () => i18n.off('languageChanged', onChange);
  }, []);

  useEffect(() => {
    saveStored(KEYS.settings, settings);
  }, [settings]);

  const update = useCallback((patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch })), []);
  const updateScheme = useCallback(
    (patch: Partial<ColourScheme>) =>
      setSettings((s) => {
        let scheme = { ...s.scheme, ...patch };
        if (scheme.startFace !== 'D') scheme = withStartFace(scheme, scheme.startFace);
        return { ...s, scheme };
      }),
    [],
  );

  const { names } = settings.scheme;
  const resolveText = useCallback(
    (text: string) => text.replaceAll('{start}', names.D).replaceAll('{last}', names.U),
    // `lang`: a new function on a language switch, so memoised texts (stage, pattern) are redone.
    [names, lang],
  );

  const api = useMemo<SettingsApi>(
    () => ({ settings, update, updateScheme, resolveText }),
    [settings, update, updateScheme, resolveText],
  );
  return (
    <SettingsContext.Provider value={api}>
      <KeymapProvider>{children}</KeymapProvider>
    </SettingsContext.Provider>
  );
}

export function useSettings(): SettingsApi {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings() must be used inside <SettingsProvider>.');
  return ctx;
}

// --- keyboard layout (kept beside the settings, under its own key) ---------------------------
const KEYMAP_KEY = 'keymap.v1';
const KeymapSchema = z.object({
  choice: z.enum(['learning', 'speed', 'custom']),
  /** The preset the custom layout was started from ("reset" goes back to it). */
  base: z.enum(['learning', 'speed']),
  custom: z.record(z.string().min(1).max(4), z.string().min(1).max(4)),
});
type StoredKeymap = z.infer<typeof KeymapSchema>;

export interface KeymapApi {
  choice: KeymapChoice;
  base: KeymapPreset;
  /** The active key → move table. */
  bindings: Bindings;
  /** The custom table (kept while another preset is active). */
  custom: Bindings;
  setChoice(c: KeymapChoice): void;
  /** Start the custom layout over from a preset (and switch to it). */
  resetCustom(base: KeymapPreset): void;
  setCustom(b: Bindings): void;
}

const KeymapContext = createContext<KeymapApi | null>(null);

function KeymapProvider({ children }: { children: ReactNode }) {
  const [stored, setStored] = useState<StoredKeymap>(() =>
    loadStored<StoredKeymap>(KEYMAP_KEY, KeymapSchema, { choice: 'learning', base: 'learning', custom: { ...PRESET_BINDINGS.learning } }),
  );
  useEffect(() => {
    saveStored(KEYMAP_KEY, stored);
  }, [stored]);
  const setChoice = useCallback((choice: KeymapChoice) => setStored((s) => ({ ...s, choice })), []);
  const resetCustom = useCallback(
    (base: KeymapPreset) => setStored({ choice: 'custom', base, custom: { ...PRESET_BINDINGS[base] } }),
    [],
  );
  const setCustom = useCallback((custom: Bindings) => setStored((s) => ({ ...s, choice: 'custom', custom })), []);
  const api = useMemo<KeymapApi>(
    () => ({
      choice: stored.choice,
      base: stored.base,
      bindings: stored.choice === 'custom' ? stored.custom : PRESET_BINDINGS[stored.choice],
      custom: stored.custom,
      setChoice,
      resetCustom,
      setCustom,
    }),
    [stored, setChoice, resetCustom, setCustom],
  );
  return <KeymapContext.Provider value={api}>{children}</KeymapContext.Provider>;
}

/** The keyboard layout for turning (preset or custom), persisted in the browser. */
export function useKeymap(): KeymapApi {
  const ctx = useContext(KeymapContext);
  if (!ctx) throw new Error('useKeymap() must be used inside <SettingsProvider>.');
  return ctx;
}
