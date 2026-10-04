// "What's wrong with your cube?" — a beginner describes their problem in plain words with
// pictures (which part → what they see) and gets the built-in patterns for it, with a way to
// watch the example or to get the moves for their own cube.
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type PieceId, SOLVED, pieceStickers } from '@shared/cube';
import type { Pattern } from '@shared/patterns';
import { useBackLayer } from '../../shell/backNav';
import { useSettings } from '../../state/settings';
import { Button, Icon, Notice, cx, usePatternText } from '../shared';
import { PARTS, type Part, type Symptom, symptomPatterns } from './cases';
import { CubeThumb, PatternThumb } from './CubeThumb';

function useColourNames() {
  const { resolveText } = useSettings();
  return { start: resolveText('{start}'), last: resolveText('{last}') };
}

function lit(pieces: PieceId[], firstFaceOnly = false) {
  return new Set(pieces.flatMap((p) => (firstFaceOnly ? pieceStickers(p).slice(0, 1) : pieceStickers(p))));
}

/** Answers so far, kept while the page is open (coming back from a pattern returns to them). */
const kept: { part: Part | null; symptom: Symptom | null } = { part: null, symptom: null };

/** Start the questions again from the first one. */
export function resetChooser() {
  kept.part = null;
  kept.symptom = null;
}

/** The question flow. `onWatch` plays a pattern on the example cube; `onShowMine` gets the moves for the user's cube. */
export default function Chooser({
  onClose,
  onWatch,
  onCopyMine,
  onShowMine,
  error,
}: {
  onClose: () => void;
  onWatch: (p: Pattern) => void;
  onCopyMine: () => void;
  onShowMine: (candidates: Pattern[]) => void;
  error?: string | null;
}) {
  const { t } = useTranslation('help');
  const names = useColourNames();
  const [part, setPartState] = useState<Part | null>(kept.part);
  const [symptom, setSymptomState] = useState<Symptom | null>(kept.symptom);
  const setPart = (p: Part | null) => {
    kept.part = p;
    kept.symptom = null;
    setPartState(p);
    setSymptomState(null);
  };
  const setSymptom = (s: Symptom | null) => {
    kept.symptom = s;
    setSymptomState(s);
  };

  // Phone Back steps back through the questions, then closes the chooser. The chooser's own
  // layer is registered here (not by the parent) so it always sits below the question layers,
  // also when the chooser comes back with answers kept (back from a pattern).
  useBackLayer(true, onClose);
  useBackLayer(part !== null && symptom === null, () => setPart(null));
  useBackLayer(symptom !== null, () => setSymptom(null));

  const back = () => (symptom ? setSymptom(null) : part ? setPart(null) : onClose());
  const heading = symptom
    ? t(`symptoms.${part!.id}.${symptom.id}.title`, names)
    : part
      ? t(`parts.${part.id}.title`)
      : t('entry.title');

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={back}
          className="-ml-2 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-[15px] font-semibold text-[var(--accent)] hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
        >
          <Icon name="prev" className="h-4 w-4" />
          {part ? t('chooser.back') : t('chooser.close')}
        </button>
        <Crumbs step={symptom ? 3 : part ? 2 : 1} />
      </div>
      <h2 className="font-display text-[22px] leading-tight font-semibold text-[var(--text)]">{heading}</h2>

      {!part && <PartPicker names={names} onPick={setPart} />}
      {part && !symptom && <SymptomPicker part={part} names={names} onPick={setSymptom} />}
      {part && symptom && (
        <Results symptom={symptom} onWatch={onWatch} onCopyMine={onCopyMine} onShowMine={onShowMine} error={error} />
      )}
    </div>
  );
}

/** Three dots: where in the three questions the user is. */
function Crumbs({ step }: { step: number }) {
  return (
    <div aria-hidden className="flex items-center gap-1.5 pr-1">
      {[1, 2, 3].map((i) => (
        <span
          key={i}
          className={cx(
            'h-2 rounded-full transition-[width,background-color]',
            i === step ? 'w-5 bg-[var(--accent)]' : 'w-2',
            i < step && 'bg-[var(--accent)] opacity-50',
            i > step && 'bg-[var(--border)]',
          )}
        />
      ))}
    </div>
  );
}

function PartPicker({ names, onPick }: { names: { start: string; last: string }; onPick: (p: Part) => void }) {
  const { t } = useTranslation('help');
  return (
    <>
      <p className="-mt-1 text-[15px] leading-snug text-[var(--text)]">
        {t('chooser.partQuestion')}{' '}
        <span className="text-[var(--muted)]">{t('chooser.partHint', names)}</span>
      </p>
      <ul className="grid grid-cols-2 gap-2">
        {PARTS.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => onPick(p)}
              className="flex h-full min-h-11 w-full flex-col items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 pt-2 pb-3 text-center transition-colors hover:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
            >
              <CubeThumb facelets={SOLVED} lit={lit(p.pieces, p.firstFaceOnly)} view={p.view} size={64} />
              <span className="text-[15px] leading-tight font-semibold text-[var(--text)]">{t(`parts.${p.id}.title`)}</span>
              <span className="text-[12.5px] leading-snug text-[var(--muted)]">{t(`parts.${p.id}.hint`, names)}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function SymptomPicker({
  part,
  names,
  onPick,
}: {
  part: Part;
  names: { start: string; last: string };
  onPick: (s: Symptom) => void;
}) {
  const { t } = useTranslation('help');
  return (
    <>
      <p className="-mt-1 text-[15px] leading-snug text-[var(--text)]">{t('chooser.symptomQuestion')}</p>
      <ul className="flex flex-col gap-2">
        {part.symptoms.map((s) => {
          const example = symptomPatterns(s)[0];
          return (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => onPick(s)}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2 pr-3 text-left transition-colors hover:border-[var(--accent)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
              >
                {example ? <PatternThumb pattern={example} size={56} className="shrink-0" /> : <span className="w-14 shrink-0" />}
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] leading-tight font-semibold text-[var(--text)]">
                    {t(`symptoms.${part.id}.${s.id}.title`, names)}
                  </span>
                  <span className="mt-0.5 block text-[13px] leading-snug text-[var(--muted)]">
                    {t(`symptoms.${part.id}.${s.id}.hint`, names)}
                  </span>
                </span>
                <Icon name="next" className="h-4 w-4 text-[var(--muted)]" />
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Results({
  symptom,
  onWatch,
  onCopyMine,
  onShowMine,
  error,
}: {
  symptom: Symptom;
  onWatch: (p: Pattern) => void;
  onCopyMine: () => void;
  onShowMine: (candidates: Pattern[]) => void;
  error?: string | null;
}) {
  const { t } = useTranslation('help');
  const patternText = usePatternText();
  const list = useMemo(() => symptomPatterns(symptom), [symptom]);
  return (
    <>
      {list.length > 0 ? (
        <>
          <p className="-mt-1 text-[14px] leading-snug text-[var(--muted)]">{t('chooser.resultsHint')}</p>
          <ul className="flex flex-col gap-2">
            {list.map((p) => {
              const text = patternText(p);
              return (
                <li key={p.id} className="flex flex-col gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
                  <div className="flex items-start gap-3">
                    <PatternThumb pattern={p} size={64} className="shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] leading-tight font-semibold text-[var(--text)]">{text.name}</p>
                      {text.description && (
                        <p className="mt-0.5 text-[13px] leading-snug text-[var(--muted)]">{text.description}</p>
                      )}
                    </div>
                  </div>
                  <Button variant="primary" onClick={() => onWatch(p)} aria-label={`${t('chooser.watch')}: ${text.name}`}>
                    <Icon name="play" className="h-4 w-4" />
                    {t('chooser.watch')}
                  </Button>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p className="text-[15px] leading-snug text-[var(--text)]">{t('chooser.noneFound')}</p>
      )}

      <section className="flex flex-col gap-3 rounded-xl bg-[var(--surface-2)] p-3">
        <h3 className="text-[15px] font-bold text-[var(--text)]">{t('chooser.onYourCube')}</h3>
        <ol className="flex flex-col gap-3">
          <li className="flex flex-col gap-1.5">
            <p className="text-[14px] leading-snug text-[var(--text)]">
              <span className="font-semibold">1.</span> {t('chooser.copyStep')}
            </p>
            <Button className="self-start" onClick={onCopyMine}>
              {t('chooser.copy')}
            </Button>
          </li>
          <li className="flex flex-col gap-1.5">
            <p className="text-[14px] leading-snug text-[var(--text)]">
              <span className="font-semibold">2.</span> {t('chooser.showStep')}
            </p>
            <Button className="self-start" onClick={() => onShowMine(list)}>
              {t('chooser.show')}
            </Button>
            {error && <Notice tone="danger">{error}</Notice>}
          </li>
        </ol>
      </section>
    </>
  );
}

/** Entry card: "What's wrong with your cube?" */
export function HelpEntry({ onOpen, className }: { onOpen: () => void; className?: string }) {
  const { t } = useTranslation('help');
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cx(
        'flex min-h-11 w-full items-center gap-3 rounded-xl border border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_8%,var(--surface))] p-2 pr-3 text-left transition-[filter] hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]',
        className,
      )}
    >
      <CubeThumb facelets={SOLVED} lit={HELP_LIT} size={48} className="shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] leading-tight font-semibold text-[var(--text)]">{t('entry.title')}</span>
        <span className="mt-0.5 block text-[13px] leading-snug text-[var(--muted)]">{t('entry.body')}</span>
      </span>
      <Icon name="next" className="h-4 w-4 text-[var(--accent)]" />
    </button>
  );
}

/** The entry picture: one flipped-looking edge lit on a greyed cube. */
const HELP_LIT = new Set(pieceStickers('UF'));
