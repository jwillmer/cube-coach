// Learn mode: the seven stages of the beginner's method as one path, each with its intro,
// algorithm, tips, patterns and a "try it yourself" practice cube. Works on the example cube;
// "Show me" and the stage's patterns play in the player shown right here.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import {
  type Face,
  type Facelets,
  type Goal,
  type PieceId,
  SOLVED,
  applyMoves,
  goalReached,
  isFaceletString,
  randomScramble,
} from '@shared/cube';
import { BUILTIN_PATTERNS, type Pattern, type Stage } from '@shared/patterns';
import { solveBeginner } from '@shared/solver';
import { useBackLayer } from '../shell/backNav';
import History from '../shell/History';
import { loadStored, removeStored, saveStored } from '../storage';
import { useMoveBar } from '../shell/moveBar';
import { useCube } from '../state/cube';
import { useProgress } from '../state/progress';
import { useSettings } from '../state/settings';
import PlayerPanel from './PlayerPanel';
import {
  AlgorithmView,
  Button,
  Icon,
  MoveChips,
  Notice,
  SectionTitle,
  cx,
  learnLoaded,
  safeMoves,
  showTab,
  usePatternText,
  useScrollTopOn,
  useStageText,
} from './shared';

type CourseStage = Exclude<Stage, 'next' | 'fun'>;

const COURSE: { stage: CourseStage; goal: Goal; layer: 'bottom' | 'middle' | 'top' }[] = [
  { stage: 'cross', goal: 'cross', layer: 'bottom' },
  { stage: 'corners', goal: 'first-layer', layer: 'bottom' },
  { stage: 'middle', goal: 'two-layers', layer: 'middle' },
  { stage: 'll-cross', goal: 'll-cross', layer: 'top' },
  { stage: 'll-edges', goal: 'll-edges', layer: 'top' },
  { stage: 'll-corners-position', goal: 'll-corners-position', layer: 'top' },
  { stage: 'll-corners-twist', goal: 'solved', layer: 'top' },
];

const OPPOSITE: Record<Face, Face> = { U: 'D', D: 'U', F: 'B', B: 'F', R: 'L', L: 'R' };

/**
 * What the Learn tab looked like when the user left it (e.g. for "Show me" in the player), so
 * coming back shows the same open stage and keeps the practice cube going. Kept for the page's
 * lifetime only.
 */
const memory: {
  open?: CourseStage | null;
  /** The player is open for this stage ("Show me" or one of its patterns). */
  player?: CourseStage | null;
  introOpen?: boolean;
} = {};

/**
 * The learner's practice cube. It lives on the example cube, which examples and "Show me" also
 * use, so it is kept here (and in localStorage, for a reload): whenever the stage's practice card
 * is on screen again, the example cube is put back to `current`.
 */
interface PracticeSession {
  stage: CourseStage;
  /** Position the practice cube was mixed to. */
  start: Facelets;
  /** Where the learner left it. */
  current: Facelets;
  daisy: boolean;
  success: boolean;
}
const PRACTICE_KEY = 'learn-practice.v1';
const FaceletsField = z.string().refine(isFaceletString);
const PracticeSchema = z.object({
  stage: z.enum(COURSE.map((c) => c.stage) as [CourseStage, ...CourseStage[]]),
  start: FaceletsField,
  current: FaceletsField,
  daisy: z.boolean(),
  success: z.boolean(),
}) as unknown as z.ZodType<PracticeSession | null>;
let practice: PracticeSession | null = loadStored<PracticeSession | null>(PRACTICE_KEY, PracticeSchema, null);
function savePractice(p: PracticeSession | null) {
  practice = p;
  if (p) saveStored(PRACTICE_KEY, p);
  else removeStored(PRACTICE_KEY);
}

/**
 * Stages the learner skipped ("I already know this"). A skipped stage is also marked done in
 * progress, so it unlocks the next one, but it is shown as "skipped", not as learned. Kept here
 * (not in the progress store) so the progress contract stays a plain done map.
 */
const SKIPPED_KEY = 'learn-skipped.v1';
const SkippedSchema = z.array(z.string()) as unknown as z.ZodType<string[]>;
let skipped: ReadonlySet<string> = new Set(loadStored<string[]>(SKIPPED_KEY, SkippedSchema, []));
const skippedListeners = new Set<() => void>();
function setSkipped(stage: CourseStage, value: boolean) {
  if (skipped.has(stage) === value) return;
  const next = new Set(skipped);
  if (value) next.add(stage);
  else next.delete(stage);
  skipped = next;
  saveStored(SKIPPED_KEY, [...next]);
  skippedListeners.forEach((l) => l());
}
function useSkipped(): ReadonlySet<string> {
  return useSyncExternalStore(
    (l) => {
      skippedListeners.add(l);
      return () => skippedListeners.delete(l);
    },
    () => skipped,
  );
}

/** Moves of a beginner solution up to `goal` (empty when already there). */
function solutionMoves(f: Facelets, goal: Goal): string[] {
  return solveBeginner(f, { upTo: goal }).flatMap((s) => s.steps.flatMap((st) => safeMoves(st.moves)));
}

export default function LearnPanel() {
  const { t } = useTranslation('panels');
  const { done, setDone } = useProgress();
  const skippedSet = useSkipped();
  const cube = useCube();
  const firstOpen = COURSE.findIndex((c) => !done[c.stage]);
  const current = firstOpen === -1 ? COURSE.length : firstOpen;
  // Skipped stages unlock the next one but don't count as learned.
  const passedCount = COURSE.filter((c) => done[c.stage]).length;
  const skippedCount = COURSE.filter((c) => done[c.stage] && skippedSet.has(c.stage)).length;
  const doneCount = passedCount - skippedCount;
  const allDone = passedCount === COURSE.length;
  const brandNew = passedCount === 0;
  const currentStage = COURSE[Math.min(current, COURSE.length - 1)]!.stage;
  // After a reload, an unfinished practice cube brings its stage back open.
  const [open, setOpen] = useState<CourseStage | null>(
    memory.open !== undefined
      ? memory.open
      : practice
        ? practice.stage
        : brandNew || allDone
          ? null
          : currentStage,
  );
  const restoredOnLoad = useRef(memory.open === undefined && !!practice);
  const [playerFor, setPlayerFor] = useState<CourseStage | null>(memory.player ?? null);
  const [introOpen, setIntroOpen] = useState(memory.introOpen ?? false);
  memory.open = open;
  memory.player = playerFor;
  memory.introOpen = introOpen;

  // Only Learn's own pattern: one played in Patterns meanwhile doesn't show up here.
  const ownId = cube.player.pattern?.id;
  const showPlayer = !!playerFor && !!ownId && (ownId.startsWith('learn/') || ownId === learnLoaded.id);
  const scrollTo = (id: string) =>
    requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: 'start', behavior: 'smooth' }));

  /** Open the stage after `stage` (or the finish card after the last one), scrolled to its top. */
  const advance = (stage: CourseStage) => {
    const i = COURSE.findIndex((c) => c.stage === stage);
    const next = COURSE[i + 1]?.stage ?? null;
    setPlayerFor(null);
    setOpen(next);
    scrollTo(next ? `learn-stage-${next}` : 'learn-top');
  };
  const backToStage = () => {
    const st = playerFor;
    setPlayerFor(null);
    if (st) {
      setOpen(st);
      // The practice card puts the practice cube back on screen; show it.
      scrollTo(practice?.stage === st ? `learn-practice-${st}` : `learn-stage-${st}`);
    }
  };
  useEffect(() => {
    if (restoredOnLoad.current && practice) scrollTo(`learn-practice-${practice.stage}`);
    restoredOnLoad.current = false;
  }, []);

  // Phone Back: player → its stage → the stage list. The stage layer stays under the player's.
  useBackLayer(open !== null, () => setOpen(null));
  useBackLayer(showPlayer, backToStage);
  const playerTopRef = useScrollTopOn(showPlayer);

  if (showPlayer && playerFor) {
    const i = COURSE.findIndex((c) => c.stage === playerFor);
    const last = i === COURSE.length - 1;
    // A "watch it first" example leads to the stage's next example (or back to the stage);
    // only "Show me" on the practice cube (ids 'learn/…') leads on to the next stage.
    const examples = BUILTIN_PATTERNS.filter((p) => p.stage === playerFor);
    const exampleIndex = examples.findIndex((p) => p.id === ownId);
    const nextExample = exampleIndex === -1 ? undefined : examples[exampleIndex + 1];
    const isShowMe = !!ownId?.startsWith('learn/');
    const hasPractice = practice?.stage === playerFor;
    const backLabel = hasPractice ? t('learn.backToPractice') : t('learn.backToStage');
    const finishAction =
      exampleIndex === -1
        ? {
            label: last ? t('learn.finishCourse') : t('learn.nextStage'),
            onClick: () => {
              // Finished the stage by watching: the practice cube has done its job.
              if (practice?.stage === playerFor) savePractice(null);
              setDone(playerFor, true);
              setSkipped(playerFor, false);
              advance(playerFor);
            },
          }
        : nextExample
          ? {
              label: t('learn.nextExample', { n: exampleIndex + 2, total: examples.length }),
              onClick: () => {
                cube.loadPattern(nextExample);
                learnLoaded.id = nextExample.id;
              },
            }
          : { label: backLabel, onClick: backToStage };
    return (
      <div ref={playerTopRef} className="min-h-full">
        <div className="px-4 pt-3 -mb-2">
          <CubeLabel kind={isShowMe ? 'showMe' : 'example'} />
        </div>
        <PlayerPanel key={ownId} compact onClose={backToStage} closeLabel={backLabel} finishAction={finishAction} />
      </div>
    );
  }

  return (
    <div id="learn-top" className="flex scroll-mt-4 flex-col gap-4 p-4">
      <header className="flex items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-[22px] leading-tight font-semibold text-[var(--text)]">{t('learn.title')}</h2>
          <p className="text-[14px] text-[var(--muted)]">
            {allDone && skippedCount === 0
              ? t('learn.allDone')
              : t('learn.progress', { done: doneCount, total: COURSE.length })}
            {skippedCount > 0 && ` · ${t('learn.skippedCount', { count: skippedCount })}`}
          </p>
        </div>
        <ProgressRing value={doneCount} total={COURSE.length} />
      </header>

      {allDone && (
        <section className="flex flex-col gap-3 rounded-2xl bg-[color-mix(in_srgb,var(--ok)_16%,var(--surface))] p-4">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--ok)] text-white">
              <Icon name="check" className="h-6 w-6" />
            </span>
            <div>
              <p className="text-lg font-bold text-[var(--text)]">{t('learn.finished.title')}</p>
              <p className="text-[14px] leading-snug text-[var(--muted)]">{t('learn.finished.body')}</p>
            </div>
          </div>
          <Button variant="primary" className="self-start" onClick={() => cube.setMode('mycube')}>
            {t('learn.finished.myCube')}
          </Button>
        </section>
      )}

      {brandNew && open === null ? (
        <FirstSteps
          onStart={() => {
            setIntroOpen(false);
            setOpen(currentStage);
            scrollTo(`learn-stage-${currentStage}`);
          }}
        />
      ) : (
        !allDone && (
          <Intro
            open={introOpen}
            onToggle={() => setIntroOpen((v) => !v)}
            onStart={() => {
              setIntroOpen(false);
              setOpen(currentStage);
              scrollTo(`learn-stage-${currentStage}`);
            }}
          />
        )
      )}
      <ol className="relative flex flex-col">
        {COURSE.map((c, i) => (
          <StageRow
            key={c.stage}
            index={i}
            entry={c}
            isCurrent={i === current}
            isLast={i === COURSE.length - 1}
            open={open === c.stage}
            onToggle={() => setOpen((o) => (o === c.stage ? null : c.stage))}
            onAdvance={() => advance(c.stage)}
            onShowPlayer={() => setPlayerFor(c.stage)}
          />
        ))}
      </ol>
    </div>
  );
}

function ProgressRing({ value, total }: { value: number; total: number }) {
  const r = 18;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 44 44" className="h-11 w-11 shrink-0" aria-hidden>
      <circle cx="22" cy="22" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="5" />
      <circle
        cx="22"
        cy="22"
        r={r}
        fill="none"
        stroke="var(--ok)"
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray={`${(value / total) * c} ${c}`}
        opacity={value > 0 ? 1 : 0}
        transform="rotate(-90 22 22)"
        className="transition-[stroke-dasharray] duration-500"
      />
      <text x="22" y="26.5" textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--text)">
        {value}
      </text>
    </svg>
  );
}

/**
 * What a brand-new learner sees first: the three things to know before turning (how to hold the
 * cube, how to read a move, how the method goes), a picture of the cube held the right way, then
 * the button into stage 1.
 */
function FirstSteps({ onStart }: { onStart: () => void }) {
  const { t } = useTranslation('panels');
  const { resolveText } = useSettings();
  const bullets = ['hold', 'moves', 'method'] as const;
  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-[var(--surface-2)] p-4">
      <h3 className="text-[17px] font-bold text-[var(--text)]">{t('learn.intro.title')}</h3>
      <div className="flex items-start gap-3">
        <ul className="flex min-w-0 flex-1 flex-col gap-2">
          {bullets.map((k) => (
            <li key={k} className="flex gap-2 text-[15px] leading-snug text-[var(--text)]">
              <Icon name="dot" className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
              <span>{resolveText(t(`learn.first.${k}`))}</span>
            </li>
          ))}
        </ul>
        <HoldPicture />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <MoveChips alg="R R' R2" />
        <Button variant="link" onClick={() => showTab('legend')}>
          {t('learn.first.readMoves')}
        </Button>
      </div>
      <p className="text-[14px] leading-snug text-[var(--muted)]">{t('learn.welcome')}</p>
      <Button variant="primary" className="self-start" onClick={onStart}>
        {t('learn.startStage1')}
        <Icon name="next" className="h-4 w-4" />
      </Button>
    </section>
  );
}

/**
 * A tiny cube seen from above with its bottom face drawn pulled out underneath: the last-layer
 * colour on top, the start colour on the bottom — how to hold the cube for the whole solve.
 */
function HoldPicture() {
  const { t } = useTranslation('panels');
  const { settings, resolveText } = useSettings();
  const top = settings.scheme.colours.U;
  const bottom = settings.scheme.colours.D;
  const side = 'color-mix(in srgb, #888 30%, var(--surface))';
  // Isometric unit vectors (x to the right-down, y to the left-down, z up).
  const X = [20, 11.5] as const;
  const Y = [-20, 11.5] as const;
  const DROP = 30;
  const pt = (x: number, y: number, z: number, oy = 0) =>
    `${48 + x * X[0] + y * Y[0]},${26 + x * X[1] + y * Y[1] - z * 23 + oy}`;
  const quad = (a: number[], b: number[], c: number[], d: number[], oy = 0) =>
    [a, b, c, d].map(([x, y, z]) => pt(x!, y!, z!, oy)).join(' ');
  const stickers: { points: string; fill: string }[] = [];
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      const [a, b] = [i / 3, (i + 1) / 3];
      const [c, d] = [j / 3, (j + 1) / 3];
      // top face (z = 1), front-right (y = 1), front-left (x = 1), pulled-out bottom (z = 0)
      stickers.push({ points: quad([a, c, 1], [b, c, 1], [b, d, 1], [a, d, 1]), fill: top });
      stickers.push({ points: quad([a, 1, 1 - c], [b, 1, 1 - c], [b, 1, 1 - d], [a, 1, 1 - d]), fill: side });
      stickers.push({ points: quad([1, a, 1 - c], [1, b, 1 - c], [1, b, 1 - d], [1, a, 1 - d]), fill: side });
      stickers.push({ points: quad([a, c, 0], [b, c, 0], [b, d, 0], [a, d, 0], DROP), fill: bottom });
    }
  const label = resolveText(t('learn.first.pictureLabel'));
  return (
    <svg viewBox="26 0 44 84" className="h-[100px] w-[52px] shrink-0" role="img" aria-label={label}>
      <title>{label}</title>
      {/* dashed guides from the cube's bottom corners to the pulled-out bottom face */}
      {[
        [1, 0, 0],
        [1, 1, 0],
        [0, 1, 0],
      ].map(([x, y, z], i) => {
        const [x1, y1] = pt(x!, y!, z!).split(',').map(Number);
        const [x2, y2] = pt(x!, y!, z!, DROP).split(',').map(Number);
        return (
          <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--muted)" strokeWidth="1" strokeDasharray="2 2" />
        );
      })}
      {stickers.map((st, i) => (
        <polygon key={i} points={st.points} fill={st.fill} stroke="rgb(0 0 0 / 0.55)" strokeWidth="1" strokeLinejoin="round" />
      ))}
    </svg>
  );
}

/** First-time explanation: what the method is, how to hold the cube, reading moves, skeleton. */
function Intro({ open, onToggle, onStart }: { open: boolean; onToggle: () => void; onStart: () => void }) {
  const { t } = useTranslation('panels');
  const { resolveText } = useSettings();
  const parts = ['method', 'hold', 'moves'] as const;
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex min-h-12 w-full items-center gap-3 rounded-2xl px-4 py-2 text-left focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
      >
        <span className="flex-1">
          <span className="block text-[16px] font-bold text-[var(--text)]">{t('learn.intro.title')}</span>
          {!open && <span className="block text-[13px] text-[var(--muted)]">{t('learn.intro.collapsed')}</span>}
        </span>
        <Icon name="chevron" className={cx('text-[var(--muted)] transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="flex flex-col gap-3 px-4 pb-4">
          {parts.map((k) => (
            <div key={k}>
              <h3 className="text-[15px] font-semibold text-[var(--text)]">{t(`learn.intro.${k}.title`)}</h3>
              <p className="text-[15px] leading-relaxed text-[var(--text)] opacity-85">
                {resolveText(t(`learn.intro.${k}.body`))}
              </p>
              {k === 'moves' && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <MoveChips alg="R R' R2" />
                  <Button variant="link" onClick={() => showTab('legend')}>
                    {t('learn.intro.openLegend')}
                  </Button>
                </div>
              )}
            </div>
          ))}
          <Button variant="primary" className="self-start" onClick={onStart}>
            {t('learn.intro.start')}
          </Button>
        </div>
      )}
    </section>
  );
}

/**
 * A small picture of the cube's three layers with the one this stage works on in its colour:
 * the start colour for the bottom, the last-layer colour for the top.
 */
function LayerMark({
  layer,
  done,
  skipped,
  current,
}: {
  layer: 'bottom' | 'middle' | 'top';
  done: boolean;
  skipped: boolean;
  current: boolean;
}) {
  const { settings } = useSettings();
  const start = settings.scheme.startFace;
  const colour =
    layer === 'bottom'
      ? settings.scheme.colours[start]
      : layer === 'top'
        ? settings.scheme.colours[OPPOSITE[start]]
        : 'var(--accent)';
  const rows: ('top' | 'middle' | 'bottom')[] = ['top', 'middle', 'bottom'];
  return (
    <span
      aria-hidden
      className={cx(
        'relative z-10 flex h-11 w-11 shrink-0 flex-col justify-center gap-[3px] rounded-xl border-2 p-[7px]',
        current ? 'border-[var(--accent)] bg-[var(--surface)]' : 'border-[var(--border)] bg-[var(--surface)]',
      )}
    >
      {rows.map((r) => (
        <span
          key={r}
          className="h-[7px] rounded-[2px]"
          style={{
            background: r === layer ? colour : 'color-mix(in srgb, #888 40%, transparent)',
            opacity: r === layer ? 1 : 0.55,
            boxShadow: r === layer ? 'inset 0 0 0 1px rgb(0 0 0 / 0.18)' : undefined,
          }}
        />
      ))}
      {done && skipped && (
        <span className="absolute -right-1.5 -bottom-1.5 grid h-5 w-5 place-items-center rounded-full border-2 border-[var(--surface)] bg-[var(--muted)] text-[var(--surface)]">
          <Icon name="stepNext" className="h-3 w-3" />
        </span>
      )}
      {done && !skipped && (
        <span className="absolute -right-1.5 -bottom-1.5 grid h-5 w-5 place-items-center rounded-full border-2 border-[var(--surface)] bg-[var(--ok)] text-white">
          <Icon name="check" className="h-3 w-3" />
        </span>
      )}
    </span>
  );
}

function StageRow({
  index,
  entry,
  isCurrent,
  isLast,
  open,
  onToggle,
  onAdvance,
  onShowPlayer,
}: {
  index: number;
  entry: (typeof COURSE)[number];
  isCurrent: boolean;
  isLast: boolean;
  open: boolean;
  onToggle: () => void;
  onAdvance: () => void;
  onShowPlayer: () => void;
}) {
  const { t } = useTranslation('panels');
  const { done } = useProgress();
  const stageText = useStageText();
  const text = stageText(entry.stage);
  const isDone = done[entry.stage] === true;
  const skippedSet = useSkipped();
  const isSkipped = isDone && skippedSet.has(entry.stage);

  return (
    <li id={`learn-stage-${entry.stage}`} className="relative flex scroll-mt-3 gap-3">
      {/* the path line */}
      {!isLast && (
        <span
          aria-hidden
          className={cx(
            'absolute top-11 bottom-0 left-[21px] w-0.5',
            isDone && !isSkipped ? 'bg-[var(--ok)]' : 'bg-[var(--border)]',
          )}
        />
      )}
      <LayerMark layer={entry.layer} done={isDone} skipped={isSkipped} current={isCurrent} />
      <div className={cx('min-w-0 flex-1', !isLast && 'pb-4')}>
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className="flex min-h-11 w-full items-center gap-2 rounded-xl text-left focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-[12px] font-semibold text-[var(--muted)]">
              {t('learn.stageN', { n: index + 1 })}
              {isCurrent && !isDone && <span className="ml-2 text-[var(--accent)]">{t('learn.upNext')}</span>}
              {isSkipped && <span className="ml-2">· {t('learn.skippedLabel')}</span>}
            </span>
            <span className="block text-[16px] leading-tight font-bold text-[var(--text)]">{text.title}</span>
          </span>
          <Icon name="chevron" className={cx('text-[var(--muted)] transition-transform', open && 'rotate-180')} />
        </button>
        {open && <StageBody entry={entry} onAdvance={onAdvance} onShowPlayer={onShowPlayer} />}
      </div>
    </li>
  );
}

function StageBody({
  entry,
  onAdvance,
  onShowPlayer,
}: {
  entry: (typeof COURSE)[number];
  onAdvance: () => void;
  onShowPlayer: () => void;
}) {
  const { t } = useTranslation('panels');
  const stageText = useStageText();
  const patternText = usePatternText();
  const cube = useCube();
  const { done, setDone } = useProgress();
  const text = stageText(entry.stage);
  const patterns = BUILTIN_PATTERNS.filter((p) => p.stage === entry.stage);
  const isDone = done[entry.stage] === true;
  const skippedSet = useSkipped();
  const isSkipped = isDone && skippedSet.has(entry.stage);
  const [confirmSkip, setConfirmSkip] = useState(false);
  const stageNumber = COURSE.findIndex((c) => c.stage === entry.stage) + 1;
  const [tipsOpen, setTipsOpen] = useState(false);
  const isLastStage = entry.stage === COURSE[COURSE.length - 1]!.stage;

  return (
    <div className="mt-1 flex flex-col gap-4">
      {text.intro && <p className="text-[15px] leading-relaxed text-[var(--text)] opacity-90">{text.intro}</p>}

      {text.algorithm && (
        <div className="rounded-xl bg-[var(--surface-2)] p-3">
          <SectionTitle>{t('learn.algorithm')}</SectionTitle>
          {text.nickname && <p className="text-[15px] font-semibold text-[var(--text)]">{text.nickname}</p>}
          <AlgorithmView alg={text.algorithm} className="mt-2" />
          <p className="mt-2 text-[13px] text-[var(--muted)]">{t('learn.chipHint')}</p>
        </div>
      )}

      {text.tips.length > 0 && (
        <div>
          <button
            type="button"
            aria-expanded={tipsOpen}
            onClick={() => setTipsOpen((v) => !v)}
            className="-ml-1 flex min-h-11 items-center gap-1.5 rounded-lg px-1 text-[14px] font-semibold text-[var(--muted)] hover:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            <Icon name="chevron" className={cx('h-4 w-4 transition-transform', tipsOpen && 'rotate-180')} />
            {t('learn.tipsToggle', { count: text.tips.length })}
          </button>
          {tipsOpen && (
          <ul className="flex flex-col gap-1.5">
            {text.tips.map((tip, i) => (
              <li key={i} className="flex gap-2 text-[15px] leading-snug text-[var(--text)]">
                <Icon name="dot" className="mt-0.5 h-4 w-4 text-[var(--accent)]" />
                <span>{tip}</span>
              </li>
            ))}
          </ul>
          )}
        </div>
      )}

      {patterns.length > 0 && (
        <div>
          <SectionTitle className="mb-1.5">{t('learn.patterns')}</SectionTitle>
          <ul className="flex flex-col gap-1.5">
            {patterns.map((p) => {
              const pt = patternText(p);
              return (
                <li
                  key={p.id}
                  className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1.5 pl-3"
                >
                  <span className="min-w-0 flex-1 text-[15px] leading-snug font-semibold text-[var(--text)]">{pt.name}</span>
                  <Button
                    variant="secondary"
                    className="shrink-0 px-3"
                    aria-label={`${t('library.play')}: ${pt.name}`}
                    onClick={() => {
                      cube.loadPattern(p);
                      learnLoaded.id = p.id;
                      onShowPlayer();
                    }}
                  >
                    <Icon name="play" className="h-4 w-4" />
                    {t('library.play')}
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <Practice entry={entry} onShowPlayer={onShowPlayer} />

      {isDone ? (
        <div id={`learn-next-${entry.stage}`} className="flex scroll-mb-4 flex-wrap items-center gap-2">
          <Button variant="primary" onClick={onAdvance}>
            {isLastStage ? t('learn.finishCourse') : t('learn.nextStage')}
            <Icon name="next" className="h-4 w-4" />
          </Button>
          <button
            type="button"
            onClick={() => {
              setDone(entry.stage, false);
              setSkipped(entry.stage, false);
            }}
            className="min-h-11 rounded-lg px-1 text-[14px] text-[var(--muted)] underline underline-offset-4 hover:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            {isSkipped ? t('learn.undoSkip') : t('learn.markNotDone')}
          </button>
        </div>
      ) : confirmSkip ? (
        <div
          role="group"
          aria-label={t('learn.skip.confirm', { n: stageNumber })}
          className="flex flex-col gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3"
        >
          <p className="text-[15px] leading-snug text-[var(--text)]">
            <strong>{t('learn.skip.confirm', { n: stageNumber })}</strong> {t('learn.skip.body')}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              onClick={() => {
                setConfirmSkip(false);
                setSkipped(entry.stage, true);
                setDone(entry.stage, true);
                // The skipped stage's practice cube has no job any more.
                if (practice?.stage === entry.stage) savePractice(null);
                onAdvance();
              }}
            >
              {t('learn.skip.yes')}
            </Button>
            <Button onClick={() => setConfirmSkip(false)}>{t('learn.skip.no')}</Button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirmSkip(true)}
          className="min-h-11 self-start rounded-lg px-1 text-[14px] text-[var(--muted)] underline underline-offset-4 hover:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
        >
          {t('learn.skip.button')}
        </button>
      )}
    </div>
  );
}

/** "Try it yourself": a fresh cube where earlier stages are solved and this one is not. */
function Practice({ entry, onShowPlayer }: { entry: (typeof COURSE)[number]; onShowPlayer: () => void }) {
  const { t } = useTranslation('panels');
  const cube = useCube();
  const { setDone } = useProgress();
  const stageText = useStageText();
  const kept = practice?.stage === entry.stage ? practice : undefined;
  const [active, setActive] = useState(!!kept);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [daisy, setDaisy] = useState(kept?.daisy ?? false);
  const [success, setSuccess] = useState(kept?.success ?? false);
  // `synced`: the cube on screen is the practice cube. Until then (e.g. an example was watched
  // meanwhile, or after a reload) it is put back, and nothing is checked or recorded.
  const [synced, setSynced] = useState(false);
  const restoring = useRef(false);
  const onExample = cube.mode === 'learn' && cube.target === 'example';
  useEffect(() => {
    const s = practice;
    if (!active || synced || !onExample || cube.busy || s?.stage !== entry.stage) return;
    if (cube.facelets === s.current && !cube.player.pattern) {
      restoring.current = false;
      setSynced(true);
    } else if (!restoring.current) {
      restoring.current = true;
      cube.clearPattern();
      cube.setFacelets(s.current);
    }
  }, [active, synced, onExample, cube, entry.stage]);
  // Record where the learner leaves the practice cube (and its progress) as they go.
  useEffect(() => {
    const s = practice;
    if (!active || !synced || !onExample || cube.busy || cube.player.pattern || s?.stage !== entry.stage) return;
    if (s.current !== cube.facelets || s.daisy !== daisy || s.success !== success)
      savePractice({ ...s, current: cube.facelets, daisy, success });
  }, [active, synced, onExample, cube.busy, cube.player.pattern, cube.facelets, daisy, success, entry.stage]);
  // While practising, show the move bar (and undo/redo) on the cube stage.
  const { request } = useMoveBar();
  useEffect(() => {
    request(active && !success);
  }, [active, success, request]);
  useEffect(() => () => request(false), [request]);

  const idx = COURSE.findIndex((c) => c.stage === entry.stage);
  const prevGoal = idx > 0 ? COURSE[idx - 1]!.goal : null;
  const reached = goalReached(cube.facelets, entry.goal);

  useEffect(() => {
    if (!active || !synced || cube.busy) return;
    if (entry.stage === 'cross' && !daisy && goalReached(cube.facelets, 'daisy')) setDaisy(true);
    // Reaching the goal by watching "Show me" in the player does not count — turning it does.
    const byPlayer = !!cube.player.pattern && !cube.detached;
    if (reached && !success && !byPlayer) {
      setSuccess(true);
      setDone(entry.stage, true);
      setSkipped(entry.stage, false);
      // Bring "Next stage" into view: on a phone it sits below the fold.
      requestAnimationFrame(() =>
        document.getElementById(`learn-next-${entry.stage}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
      );
    }
  }, [active, synced, cube.busy, cube.facelets, cube.player.pattern, cube.detached, reached, success, daisy, entry.stage, setDone]);

  const generate = async () => {
    setPreparing(true);
    setError(null);
    try {
      let f: Facelets = SOLVED;
      for (let attempt = 0; attempt < 8; attempt++) {
        f = applyMoves(SOLVED, await randomScramble());
        if (prevGoal) f = applyMoves(f, solutionMoves(f, prevGoal));
        if (!goalReached(f, entry.goal)) break;
      }
      savePractice({ stage: entry.stage, start: f, current: f, daisy: false, success: false });
      cube.clearPattern();
      cube.setFacelets(f);
      restoring.current = false;
      setSynced(false);
      setActive(true);
      setSuccess(false);
      setDaisy(false);
    } catch (e) {
      setError(t('learn.practice.failed', { reason: (e as Error).message }));
    } finally {
      setPreparing(false);
    }
  };

  const showMe = () => {
    setError(null);
    try {
      const sol = solveBeginner(cube.facelets, { upTo: entry.goal });
      const steps = sol.flatMap((s) => s.steps);
      if (steps.length === 0) {
        setError(t('learn.practice.alreadyThere'));
        return;
      }
      const focus = [...new Set(steps.flatMap((s) => s.focus ?? []))] as PieceId[];
      const p: Pattern = {
        id: `learn/${entry.stage}/${Date.now()}`,
        source: 'builtin',
        stage: entry.stage,
        name: stageText(entry.stage).title,
        description: t('learn.practice.showMeDescription'),
        start: cube.facelets,
        goal: entry.goal,
        focus,
        steps,
        createdAt: new Date().toISOString(),
      };
      cube.loadPattern(p);
      onShowPlayer();
    } catch (e) {
      setError(t('learn.practice.solverFailed', { reason: (e as Error).message }));
    }
  };

  return (
    <div
      id={`learn-practice-${entry.stage}`}
      className={cx(
        'scroll-mt-3 rounded-2xl border-2 p-3',
        active ? 'border-[var(--accent)]' : 'border-dashed border-[var(--border)]',
      )}
    >
      {active && <CubeLabel kind="practice" className="mb-1.5" />}
      <h4 className="text-[16px] font-bold text-[var(--text)]">{t('learn.practice.title')}</h4>
      <p className="mt-0.5 text-[14px] leading-snug text-[var(--muted)]">
        {active ? t('learn.practice.active') : t('learn.practice.body')}
      </p>

      {active && entry.stage === 'cross' && (
        <ol className="mt-2 flex flex-col gap-1">
          {(
            [
              ['daisy', daisy || reached],
              ['cross', reached],
            ] as const
          ).map(([k, ok]) => (
            <li key={k} className="flex items-center gap-2 text-[14px] text-[var(--text)]">
              <span
                className={cx(
                  'grid h-5 w-5 shrink-0 place-items-center rounded-full',
                  ok ? 'bg-[var(--ok)] text-white' : 'border-2 border-[var(--border)]',
                )}
              >
                {ok && <Icon name="check" className="h-3 w-3" />}
              </span>
              {t(`learn.practice.sub.${k}`)}
            </li>
          ))}
        </ol>
      )}

      {active && !success && entry.stage !== 'cross' && hasText(stageText(entry.stage).goal) && (
        <p className="mt-2 text-[14px] text-[var(--text)]">
          <span className="font-semibold">{t('learn.practice.goal')}</span> {stageText(entry.stage).goal}
        </p>
      )}

      {success && (
        <div className="mt-3 flex flex-col gap-2">
          <Notice tone="ok">
            <strong>{t('learn.practice.success')}</strong> {t('learn.practice.successBody')}
          </Notice>
        </div>
      )}
      {error && (
        <div className="mt-3">
          <Notice tone="danger">{error}</Notice>
        </div>
      )}

      {active && synced && onExample && !success && !cube.player.pattern && <History className="mt-3" />}

      <div className="mt-3 flex flex-wrap gap-2">
        {success ? (
          <>
            <Button onClick={() => void generate()} disabled={preparing}>
              {t('learn.practice.again')}
            </Button>
          </>
        ) : (
          <>
            <Button variant={active ? 'secondary' : 'primary'} onClick={() => void generate()} disabled={preparing || cube.busy}>
              {preparing ? t('learn.practice.preparing') : active ? t('learn.practice.newCube') : t('learn.practice.start')}
            </Button>
            {active && (
              <Button variant="primary" onClick={showMe} disabled={cube.busy || !synced}>
                {t('learn.practice.showMe')}
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

const hasText = (s: string) => s.trim().length > 0;

/** Says which cube is on screen: an example, the learner's practice cube, or "Show me" on it. */
function CubeLabel({ kind, className }: { kind: 'example' | 'practice' | 'showMe'; className?: string }) {
  const { t } = useTranslation('panels');
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold',
        kind === 'example'
          ? 'bg-[var(--surface-2)] text-[var(--muted)]'
          : 'bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[var(--accent)]',
        className,
      )}
    >
      <Icon name="dot" className="h-3.5 w-3.5" />
      {t(`learn.cubeLabel.${kind}`)}
    </span>
  );
}
