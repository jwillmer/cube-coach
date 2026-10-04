// "Copy your real cube": a guided flow that copies the cube in the user's hand one side at a
// time. Each side is a big 3×3 grid; between sides the user turns the whole real cube and the
// 3D cube above turns the same way (it shows the painted copy, unknown stickers grey, through
// the cube state's paint preview). A half-finished copy is kept in localStorage.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { type Face, applyMoves, invertMoves, simplifyMoves, validate } from '@shared/cube';
import { useCube } from '../../state/cube';
import { useSettings } from '../../state/settings';
import { loadStored, removeStored, saveStored } from '../../storage';
import { Button, Hint, SectionTitle } from '../ui';
import HoldHint, { type HintMove } from './HoldHint';
import {
  OFFSET,
  STEPS,
  SUMMARY,
  UNKNOWN,
  blankPaint,
  grip,
  isCentre,
  overPainted,
  setSticker,
  sideOf,
  sidesOfSlot,
  stepRotation,
  unknownOn,
} from './steps';

const STORE_KEY = 'paint.v1';
const StoredSchema = z.object({
  paint: z.string().regex(/^[URFDLB?]{54}$/),
  step: z.number().int().min(0).max(SUMMARY),
  brush: z.enum(['U', 'R', 'F', 'D', 'L', 'B']),
});
type Stored = z.infer<typeof StoredSchema>;

/** Palette order: start colour and its opposite first, then the sides. */
const PALETTE: Face[] = ['D', 'U', 'F', 'R', 'B', 'L'];
const nextColour = (c: Face): Face => PALETTE[(PALETTE.indexOf(c) + 1) % PALETTE.length]!;

/** Hint drawing per step: the grip you are in before turning, and the turn to make. */
const HINTS: { from: number; move: HintMove }[] = [
  { from: 0, move: 'none' },
  { from: 0, move: 'left' },
  { from: 1, move: 'left' },
  { from: 2, move: 'left' },
  { from: 0, move: 'towards' },
  { from: 4, move: 'away2' },
];

const BASE_MS = 520;

/** Dark or light text for a label on a sticker colour. */
function inkOn(colour: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(colour.trim());
  if (!m) return '#111';
  const n = parseInt(m[1]!, 16);
  const lum = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
  return lum > 150 ? '#111' : '#fff';
}

function reducedMotion() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function loadSession(): Stored | null {
  return loadStored<Stored | null>(STORE_KEY, StoredSchema.nullable(), null);
}

interface FlowProps {
  initial: Stored;
  onPause(): void;
  onDone(): void;
}

function Flow({ initial, onPause, onDone }: FlowProps) {
  const { t } = useTranslation('shell');
  const cube = useCube();
  const { settings } = useSettings();
  const { colours, names, body } = settings.scheme;
  const [paint, setPaint] = useState(initial.paint);
  const [step, setStep] = useState(initial.step);
  const [brush, setBrush] = useState<Face>(initial.brush);
  const topRef = useRef<HTMLDivElement>(null);

  // --- live preview on the 3D cube, turned the way the real cube is held -------------------
  const { setPreview, viewRef, setViewPreset } = cube;
  const paintRef = useRef(paint);
  paintRef.current = paint;
  const stepRef = useRef(step);
  stepRef.current = step;
  const orient = useRef<string[]>(stepRotation(initial.step));
  const queue = useRef<Promise<void>>(Promise.resolve());
  const speed = useRef(settings.speed);
  speed.current = settings.speed;

  useEffect(() => setPreview(applyMoves(paint, orient.current)), [paint, setPreview]);
  useEffect(() => {
    setViewPreset('front-right');
    return () => setPreview(null);
  }, [setPreview, setViewPreset]);

  /** Turn the 3D cube (animated, one whole-cube turn at a time) to the grip of the current step. */
  const turnView = useCallback(() => {
    queue.current = queue.current.then(async () => {
      const moves = simplifyMoves([...invertMoves(orient.current), ...stepRotation(stepRef.current)]);
      for (const m of moves) {
        const view = viewRef.current;
        if (view && !reducedMotion()) {
          try {
            await view.animateMove(m, (BASE_MS / speed.current) * (m.includes('2') ? 1.5 : 1));
          } catch {
            // The view could not animate: just show the result.
          }
        }
        flushSync(() => {
          orient.current = simplifyMoves([...orient.current, m]);
          setPreview(applyMoves(paintRef.current, orient.current));
        });
      }
    });
  }, [viewRef, setPreview]);

  const goTo = (next: number) => {
    setStep(next);
    stepRef.current = next;
    turnView();
    topRef.current?.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
  };

  // --- remember the session -----------------------------------------------------------------
  useEffect(() => {
    saveStored(STORE_KEY, { paint, step, brush } satisfies Stored);
  }, [paint, step, brush]);

  const face = STEPS[step];
  const tooMany = useMemo(() => overPainted(paint), [paint]);

  const paintCell = (i: number) => {
    if (isCentre(i)) return;
    const cur = paint[i]!;
    const value = cur === UNKNOWN ? brush : nextColour(cur as Face);
    setBrush(value);
    setPaint((p) => setSticker(p, i, value));
  };

  const dots = (
    <ol className="flex items-center gap-0.5" aria-label={t('paint.sideOf', { n: Math.min(step + 1, 6) })}>
      {STEPS.map((f, s) => {
        const left = unknownOn(paint, f);
        const current = s === step;
        return (
          <li key={f}>
            <button
              type="button"
              onClick={() => goTo(s)}
              aria-current={current ? 'step' : undefined}
              aria-label={t('paint.goSide', { side: t(`paint.side.${f}`), colour: names[f] })}
              className="flex size-10 items-center justify-center rounded-full min-[400px]:size-11"
            >
              <span
                className={`flex size-5 items-center justify-center rounded-full transition min-[400px]:size-6 ${
                  current ? 'scale-125 ring-[2.5px] ring-[var(--accent)] ring-offset-2 ring-offset-[var(--surface)]' : ''
                } ${left === 0 ? '' : 'opacity-45'}`}
                style={{ background: colours[f], boxShadow: `inset 0 0 0 1.5px ${body}` }}
              />
            </button>
          </li>
        );
      })}
      <li>
        <button
          type="button"
          onClick={() => goTo(SUMMARY)}
          aria-current={step === SUMMARY ? 'step' : undefined}
          aria-label={t('paint.goSummary')}
          className={`flex h-11 items-center rounded-full px-2 text-[14px] font-semibold ${
            step === SUMMARY ? 'text-[var(--accent)] underline underline-offset-4' : 'text-[var(--muted)]'
          }`}
        >
          {t('paint.summaryStep')}
        </button>
      </li>
    </ol>
  );

  return (
    <div ref={topRef} className="flex scroll-mt-3 flex-col gap-3">
      <div className="-mx-2">{dots}</div>

      {face ? (
        <Side
          key={face}
          face={face}
          step={step}
          paint={paint}
          brush={brush}
          tooMany={tooMany}
          onBrush={setBrush}
          onCell={paintCell}
          onFill={() =>
            setPaint((p) => {
              let out = p;
              for (let k = 0; k < 9; k++) if (out[OFFSET[face] + k] === UNKNOWN) out = setSticker(out, OFFSET[face] + k, brush);
              return out;
            })
          }
          onClear={() =>
            setPaint((p) => {
              let out = p;
              for (let k = 0; k < 9; k++) if (!isCentre(OFFSET[face] + k)) out = setSticker(out, OFFSET[face] + k, UNKNOWN);
              return out;
            })
          }
        />
      ) : (
        <Summary
          paint={paint}
          onSide={(f) => goTo(STEPS.indexOf(f))}
          onUse={() => {
            if (cube.playerTarget === 'mine') cube.clearPattern();
            setPreview(null);
            cube.setCube('mine', paint);
            removeStored(STORE_KEY);
            onDone();
          }}
        />
      )}

      <div className="flex flex-col gap-1">
        <div className="flex gap-2">
          <Button className="flex-1" disabled={step === 0} onClick={() => goTo(step - 1)}>
            {t('paint.back')}
          </Button>
          {step < SUMMARY && (
            <Button variant="primary" className="flex-[2]" onClick={() => goTo(step + 1)}>
              {step === SUMMARY - 1 ? t('paint.check') : t('paint.next')}
            </Button>
          )}
        </div>
        <Button variant="ghost" onClick={onPause} className="self-center text-[var(--muted)]">
          {t('paint.pause')}
        </Button>
      </div>
    </div>
  );
}

interface SideProps {
  face: Face;
  step: number;
  paint: string;
  brush: Face;
  tooMany: { face: Face; count: number }[];
  onBrush(f: Face): void;
  onCell(i: number): void;
  onFill(): void;
  onClear(): void;
}

function Side({ face, step, paint, brush, tooMany, onBrush, onCell, onFill, onClear }: SideProps) {
  const { t } = useTranslation('shell');
  const { colours, names, body } = useSettings().settings.scheme;
  const hint = HINTS[step]!;
  const g = grip(step);
  const cells = sideOf(paint, face);
  const left = cells.filter((c) => c === UNKNOWN).length;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2 rounded-2xl bg-[var(--surface-2)] py-2 pr-3 pl-1">
        <HoldHint grip={grip(hint.from)} move={hint.move} colours={colours} body={body} bottom={colours.D} />
        <div className="flex flex-col gap-0.5">
          <p className="text-[15px] font-semibold">
            {t('paint.sideOf', { n: step + 1 })}: {t(`paint.side.${face}`)}
          </p>
          <p className="text-[15px] leading-snug">
            {t(`paint.how.${face}`, { start: names.D, front: names.F, face: names[face] })}
          </p>
        </div>
      </div>

      <div className="flex items-start justify-center gap-3">
        <div className="flex w-[212px] shrink flex-col items-center gap-1">
          <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--muted)]">
            <svg viewBox="0 0 12 12" className="size-3" aria-hidden="true">
              <path d="M6 1.5 10.5 7h-9z" fill="currentColor" />
            </svg>
            <span className="size-3 rounded-full" style={{ background: colours[g.top], boxShadow: `0 0 0 1px ${body}` }} />
            {t('paint.onTop', { colour: names[g.top] })}
          </p>
          <div
            className="grid w-full touch-manipulation grid-cols-3 gap-[5px] rounded-[16px] p-[6px] select-none"
            style={{ background: body }}
          >
            {cells.map((c, k) => {
              const i = OFFSET[face] + k;
              if (isCentre(i)) {
                return (
                  <div
                    key={k}
                    role="img"
                    aria-label={t('paint.centre', { colour: names[face] })}
                    className="flex aspect-square min-h-14 items-center justify-center overflow-hidden rounded-[14%] p-0.5 text-center text-[12px] leading-tight font-bold break-words"
                    style={{ background: colours[face], color: inkOn(colours[face]) }}
                  >
                    {names[face]}
                  </div>
                );
              }
              const known = c !== UNKNOWN;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => onCell(i)}
                  aria-label={t('paint.cell', { n: k + 1, colour: known ? names[c as Face] : t('paint.unknown') })}
                  className={`flex aspect-square min-h-14 items-center justify-center rounded-[14%] text-[24px] font-bold transition-transform active:scale-90 ${
                    known ? '' : 'bg-[var(--surface-2)] text-[var(--muted)]'
                  }`}
                  style={known ? { background: colours[c as Face] } : undefined}
                >
                  {known ? '' : '?'}
                </button>
              );
            })}
          </div>
        </div>

        <div role="radiogroup" aria-label={t('paint.palette')} className="mt-5 grid w-[116px] shrink-0 grid-cols-2 gap-1">
          {PALETTE.map((f) => (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={brush === f}
              onClick={() => onBrush(f)}
              className={`flex min-h-[62px] flex-col items-center justify-center gap-0.5 rounded-2xl border-2 transition ${
                brush === f ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-transparent'
              }`}
            >
              <span className="size-9 rounded-xl" style={{ background: colours[f], boxShadow: `inset 0 0 0 2px ${body}` }} />
              <span className="max-w-full truncate px-0.5 text-[12px] font-semibold">{names[f]}</span>
            </button>
          ))}
        </div>
      </div>

      <p className="text-[14px] text-[var(--muted)]">{t('paint.tapHelp')}</p>

      <div className="flex flex-wrap gap-2">
        <Button disabled={left === 0} onClick={onFill}>
          <span className="size-4 rounded-md" style={{ background: colours[brush], boxShadow: `inset 0 0 0 1.5px ${body}` }} />
          {t('paint.fillRest', { colour: names[brush] })}
        </Button>
        <Button variant="ghost" disabled={left === 8} onClick={onClear}>
          {t('paint.clearSide')}
        </Button>
      </div>

      <div role="status" className="flex flex-col gap-1 text-[15px]">
        <p className={left === 0 ? 'text-[var(--ok)]' : 'text-[var(--muted)]'}>
          {left === 0 ? t('paint.sideDone') : t('paint.leftOnSide', { count: left })}
        </p>
        {tooMany.map((x) => (
          <p key={x.face} className="text-[var(--danger)]">
            {t('paint.tooMany', { colour: names[x.face], count: x.count })}
          </p>
        ))}
      </div>
    </div>
  );
}

function Summary({ paint, onSide, onUse }: { paint: string; onSide(f: Face): void; onUse(): void }) {
  const { t } = useTranslation('shell');
  const { colours, names, body } = useSettings().settings.scheme;
  const missing = STEPS.map((f) => ({ face: f, count: unknownOn(paint, f) })).filter((x) => x.count > 0);
  const result = useMemo(() => (missing.length ? null : validate(paint)), [paint, missing.length]);
  const slot = result && !result.ok ? /\(at ([URFDLB]{2,3})\)/.exec(result.message)?.[1] : undefined;
  const suspects = slot ? sidesOfSlot(slot) : [];

  const sideButton = (f: Face, label: string) => (
    <Button key={f} onClick={() => onSide(f)} className="justify-start">
      <span className="size-5 rounded-md" style={{ background: colours[f], boxShadow: `inset 0 0 0 1.5px ${body}` }} />
      {label}
    </Button>
  );

  const colourLine = (f: Face, label: string) => (
    <p key={f} className="flex items-center gap-2 text-[15px]">
      <span className="size-5 rounded-md" style={{ background: colours[f], boxShadow: `inset 0 0 0 1.5px ${body}` }} />
      {label}
    </p>
  );
  const heading = <p className="text-[17px] font-semibold">{t('paint.summaryTitle')}</p>;
  if (missing.length) {
    return (
      <div className="flex flex-col gap-2">
        {heading}
        <Hint>{t('paint.missingIntro')}</Hint>
        {missing.map((x) => sideButton(x.face, t('paint.missing', { side: t(`paint.side.${x.face}`), count: x.count })))}
      </div>
    );
  }
  if (result?.ok) {
    return (
      <div className="flex flex-col gap-3">
        {heading}
        <p role="status" className="text-[16px] leading-relaxed text-[var(--ok)]">
          {t('paint.ok')}
        </p>
        <Button variant="primary" onClick={onUse} className="min-h-12">
          {t('paint.useThis')}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      {heading}
      <p role="status" className="text-[16px] leading-relaxed text-[var(--danger)]">
        {result ? t(`paint.problem.${result.code}`, { start: names.D, front: names.F }) : null}
      </p>
      {result && !result.ok && result.code === 'colour-count' &&
        STEPS.map((f) => {
          const count = paint.split('').filter((c) => c === f).length;
          return count === 9 ? null : colourLine(f, t('paint.countOff', { colour: names[f], count }));
        })}
      {suspects.length > 0 && (
        <>
          <Hint>{t('paint.lookAgain')}</Hint>
          {suspects.map((f) => sideButton(f, `${t(`paint.side.${f}`)} (${names[f]})`))}
        </>
      )}
    </div>
  );
}

/** Entry card + the flow. Lives in My cube → Set up. */
export default function CopyCube() {
  const { t } = useTranslation('shell');
  const [session, setSession] = useState<Stored | null>(() => loadSession());
  const [active, setActive] = useState<Stored | null>(null);
  const [done, setDone] = useState(false);

  if (active) {
    return (
      <Flow
        initial={active}
        onPause={() => {
          setSession(loadSession());
          setActive(null);
        }}
        onDone={() => {
          setActive(null);
          setSession(null);
          setDone(true);
        }}
      />
    );
  }

  const fresh = (): Stored => ({ paint: blankPaint(), step: 0, brush: 'D' });
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <SectionTitle>{t('paint.title')}</SectionTitle>
        <Hint>{t('paint.intro')}</Hint>
        <Hint>{t('paint.order')}</Hint>
      </div>
      {done && (
        <p role="status" className="text-[15px] text-[var(--ok)]">
          {t('paint.used')}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {session ? (
          <>
            <Button variant="primary" onClick={() => setActive(session)}>
              {t('paint.continue', { n: Math.min(session.step + 1, 6) })}
            </Button>
            <Button
              onClick={() => {
                removeStored(STORE_KEY);
                setActive(fresh());
              }}
            >
              {t('paint.startOver')}
            </Button>
          </>
        ) : (
          <Button
            variant="primary"
            onClick={() => {
              setDone(false);
              setActive(fresh());
            }}
          >
            {t('paint.start')}
          </Button>
        )}
      </div>
    </div>
  );
}
