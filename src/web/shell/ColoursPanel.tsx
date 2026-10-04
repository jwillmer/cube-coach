// Colours: make the screen look like the cube in your hand.
import { useTranslation } from 'react-i18next';
import type { Face } from '@shared/cube';
import { PRESET_IDS, presetScheme, useSettings } from '../state/settings';
import ColourPicker, { BODY_SWATCHES, FACE_SWATCHES } from './ColourPicker';
import { Hint, SectionTitle } from './ui';

const ROW_ORDER: Face[] = ['D', 'U', 'F', 'B', 'R', 'L'];
const MINI_NET: [Face, number, number][] = [
  ['U', 2, 1],
  ['L', 1, 2],
  ['F', 2, 2],
  ['R', 3, 2],
  ['B', 4, 2],
  ['D', 2, 3],
];
const BODY_BLACK = '#16171c';
const BODY_WHITE = '#eceef3';

function MiniNet() {
  const { t } = useTranslation('shell');
  const { colours, names, body } = useSettings().settings.scheme;
  return (
    <div aria-hidden="true" className="grid w-full max-w-[300px] grid-cols-4 gap-1.5">
      {MINI_NET.map(([face, c, r]) => (
        <div
          key={face}
          className="flex aspect-square flex-col items-center justify-end rounded-xl p-1 text-center text-[11px] leading-tight font-semibold"
          style={{ gridColumn: c, gridRow: r, background: colours[face], boxShadow: `0 0 0 3px ${body}` }}
        >
          <span className="max-w-full truncate rounded-md bg-black/45 px-1 text-white">{names[face]}</span>
          <span className="sr-only">{t(`faces.${face}`)}</span>
        </div>
      ))}
    </div>
  );
}

export default function ColoursPanel() {
  const { t } = useTranslation('shell');
  const { settings, update, updateScheme } = useSettings();
  const { scheme } = settings;
  const bodyKind = scheme.body === BODY_BLACK ? 'black' : scheme.body === BODY_WHITE ? 'white' : 'custom';

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <SectionTitle>{t('colours.title')}</SectionTitle>
        <Hint>{t('colours.intro')}</Hint>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-[15px] font-semibold">{t('colours.preset')}</legend>
        <div className="flex flex-wrap gap-2">
          {[...PRESET_IDS, 'custom' as const].map((p) => {
            const active = scheme.preset === p;
            const s = p === 'custom' ? scheme : presetScheme(p);
            return (
              <button
                key={p}
                type="button"
                aria-pressed={active}
                disabled={p === 'custom'}
                onClick={() => p !== 'custom' && update({ scheme: presetScheme(p) })}
                className={`flex min-h-11 items-center gap-2 rounded-xl border-2 px-3 text-[15px] font-semibold transition ${
                  active ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-[var(--border)] bg-[var(--surface)] disabled:hidden'
                }`}
              >
                <span className="flex gap-0.5 rounded-md p-0.5" style={{ background: s.body }} aria-hidden="true">
                  {(['D', 'F', 'R', 'U'] as Face[]).map((f) => (
                    <span key={f} className="size-2.5 rounded-[2px]" style={{ background: s.colours[f] }} />
                  ))}
                </span>
                {t(`colours.presets.${p}`)}
              </button>
            );
          })}
        </div>
      </fieldset>

      <MiniNet />

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-[15px] font-semibold">{t('colours.start')}</legend>
        <Hint className="mb-1">{t('colours.startHint', { last: scheme.names.U })}</Hint>
        <div role="radiogroup" aria-label={t('colours.start')} className="flex flex-wrap gap-2">
          {ROW_ORDER.map((f) => (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={f === 'D'}
              aria-label={scheme.names[f]}
              title={scheme.names[f]}
              onClick={() => updateScheme({ startFace: f })}
              className={`size-11 rounded-full ring-1 ring-black/15 transition ${
                f === 'D' ? 'outline-3 outline-offset-2 outline-[var(--accent)]' : ''
              }`}
              style={{ background: scheme.colours[f] }}
            />
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-2">
        {ROW_ORDER.map((f) => (
          <div key={f} className="flex items-center gap-3 rounded-2xl bg-[var(--surface-2)] p-2">
            <ColourPicker
              value={scheme.colours[f]}
              label={t('colours.colourPicker', { face: t(`faces.${f}`) })}
              swatches={FACE_SWATCHES}
              others={ROW_ORDER.filter((o) => o !== f).map((o) => ({ hex: scheme.colours[o], name: scheme.names[o] }))}
              onChange={(hex) => updateScheme({ preset: 'custom', colours: { ...scheme.colours, [f]: hex } })}
              className="size-11 shrink-0 cursor-pointer rounded-xl ring-1 ring-black/15 transition hover:scale-105 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-[13px] text-[var(--muted)]">
                {t(`faces.${f}`)}
                {(f === 'D' || f === 'U') && (
                  <span className="ml-2 rounded-full bg-[var(--accent-soft)] px-2 py-px text-[12px] font-semibold text-[var(--accent)]">
                    {t(f === 'D' ? 'colours.startTag' : 'colours.lastTag')}
                  </span>
                )}
              </span>
              <input
                value={scheme.names[f]}
                aria-label={t('colours.namePicker', { face: t(`faces.${f}`) })}
                onChange={(e) => updateScheme({ names: { ...scheme.names, [f]: e.target.value } })}
                className="min-h-9 w-full rounded-lg border border-transparent bg-transparent px-1 text-[16px] font-semibold outline-none focus:border-[var(--accent)] focus:bg-[var(--surface)]"
              />
            </div>
          </div>
        ))}
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-[15px] font-semibold">{t('colours.body')}</legend>
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ['black', BODY_BLACK],
              ['white', BODY_WHITE],
            ] as const
          ).map(([k, c]) => (
            <button
              key={k}
              type="button"
              aria-pressed={bodyKind === k}
              onClick={() => updateScheme({ body: c })}
              className={`flex min-h-11 items-center gap-2 rounded-xl border-2 px-3 text-[15px] font-semibold ${
                bodyKind === k ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-[var(--border)] bg-[var(--surface)]'
              }`}
            >
              <span className="size-5 rounded-md ring-1 ring-black/20" style={{ background: c }} />
              {t(k === 'black' ? 'colours.bodyBlack' : 'colours.bodyWhite')}
            </button>
          ))}
          <ColourPicker
            value={scheme.body}
            label={t('colours.picker.bodyLabel')}
            swatches={BODY_SWATCHES}
            onChange={(hex) => updateScheme({ body: hex })}
            className={`flex min-h-11 items-center gap-2 rounded-xl border-2 px-3 text-[15px] font-semibold ${
              bodyKind === 'custom' ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-[var(--border)] bg-[var(--surface)]'
            }`}
          >
            <span aria-hidden="true" className="size-5 rounded-md ring-1 ring-black/20" style={{ background: scheme.body }} />
            {t('colours.bodyCustom')}
          </ColourPicker>
        </div>
      </fieldset>
    </div>
  );
}
