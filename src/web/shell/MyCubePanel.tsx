// My cube: mirror the cube in your hand, ask the solver what to do next, and follow it move by
// move. The set-up tools (scramble, paint, reset, share) sit in a collapsible section.
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type Facelets, type GoalName, goalReached, parseMoves, validate } from '@shared/cube';
import type { Pattern, Stage, Step } from '@shared/patterns';
import { stageContent } from '@shared/content/content';
import { solveBeginner } from '@shared/solver';
import { HelpEntry } from '../panels/help/Chooser';
import { SETUP_EVENT, openHelp, takeSetupRequest } from '../panels/help/nav';
import { showTab } from '../panels/shared';
import { useCube } from '../state/cube';
import { useSettings } from '../state/settings';
import SetupPanel from './SetupPanel';
import { Button, ChevronIcon, Hint, SectionTitle } from './ui';

/** The goal each solver stage ends at. */
const STAGE_GOAL: Partial<Record<Stage, GoalName>> = {
  cross: 'cross',
  corners: 'first-layer',
  middle: 'two-layers',
  'll-cross': 'll-cross',
  'll-edges': 'll-edges',
  'll-corners-position': 'll-corners-position',
  'll-corners-twist': 'solved',
};

type NextHint =
  | { kind: 'next'; for: Facelets; stage: Stage; goal: GoalName; steps: Step[] }
  | { kind: 'solved'; for: Facelets }
  | { kind: 'error'; for: Facelets; message: string };

function capitalise(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function useStageTitle() {
  const { resolveText } = useSettings();
  return (stage: Stage) => {
    try {
      return capitalise(resolveText(stageContent(stage).title));
    } catch {
      return stage;
    }
  };
}

function safeMoves(alg: string): string[] {
  try {
    return parseMoves(alg);
  } catch {
    return [];
  }
}

function MoveChips({ moves, current }: { moves: string[]; current?: number }) {
  const { t } = useTranslation('shell');
  const { setHighlightMove } = useCube();
  useEffect(() => () => setHighlightMove(null), [setHighlightMove]);
  return (
    <ol aria-label={t('mycube.guide.moves')} className="flex flex-wrap gap-1.5">
      {moves.map((m, i) => (
        <li
          key={i}
          aria-current={i === current ? 'step' : undefined}
          onPointerEnter={(e) => e.pointerType === 'mouse' && setHighlightMove(m)}
          onPointerLeave={() => setHighlightMove(null)}
          className={`flex h-10 min-w-10 items-center justify-center rounded-[10px] border px-2 font-display text-[17px] font-semibold transition ${
            i === current
              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-text)]'
              : current !== undefined && i < current
                ? 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)]'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)]'
          }`}
        >
          {m}
        </li>
      ))}
    </ol>
  );
}

/** Move-by-move guide while a "Show me" pattern plays on the user's cube. */
function Guide() {
  const { t } = useTranslation('shell');
  const { resolveText } = useSettings();
  const stageTitle = useStageTitle();
  const cube = useCube();
  const { pattern, index, total, stepIndex, stepStarts, playing } = cube.player;
  if (!pattern) return null;
  const step = pattern.steps[stepIndex]!;
  const moves = safeMoves(step.moves);
  const start = stepStarts[stepIndex] ?? 0;
  const done = index >= total && !cube.detached;

  return (
    <section aria-live="polite" className="flex flex-col gap-3 rounded-2xl border border-[var(--accent)] bg-[var(--accent-soft)]/40 p-4">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-[14px] font-semibold text-[var(--accent)]">{t('mycube.guide.label', { stage: stageTitle(pattern.stage) })}</p>
        <p className="shrink-0 text-[14px] text-[var(--muted)]">
          {t('mycube.guide.step', { n: stepIndex + 1, total: pattern.steps.length })}
        </p>
      </div>
      {done ? (
        <p className="text-[17px] font-semibold text-[var(--ok)]">{t('mycube.guide.done')}</p>
      ) : (
        <>
          <h3 className="font-display text-[19px] font-semibold">{capitalise(resolveText(step.title))}</h3>
          <p className="text-[15px] leading-relaxed text-[var(--text)]">{resolveText(step.explain)}</p>
          <MoveChips moves={moves} current={cube.detached ? undefined : index - start} />
        </>
      )}
      {cube.detached && (
        <div className="flex flex-col gap-2">
          <p role="status" className="text-[15px] text-[var(--danger)]">
            {t('mycube.guide.detached')}
          </p>
          <Button variant="primary" className="self-start" onClick={() => void cube.stepBack()}>
            {t('mycube.guide.restart')}
          </Button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {!done && !cube.detached && (
          <>
            <Button onClick={() => void cube.moveBack()} disabled={index <= 0}>
              {t('mycube.guide.prev')}
            </Button>
            <Button variant="primary" onClick={() => void cube.moveForward()}>
              {t('mycube.guide.next')}
            </Button>
            <Button onClick={() => (playing ? cube.pause() : cube.play())}>
              {playing ? t('mycube.guide.pause') : t('mycube.guide.play')}
            </Button>
          </>
        )}
        <Button variant="ghost" onClick={cube.clearPattern}>
          {t('mycube.guide.stop')}
        </Button>
      </div>
    </section>
  );
}

function WhatsNext() {
  const { t } = useTranslation('shell');
  const { t: th } = useTranslation('help');
  const { resolveText } = useSettings();
  const stageTitle = useStageTitle();
  const cube = useCube();
  const [hint, setHint] = useState<NextHint | null>(null);

  // Worked out by itself whenever My cube changes — right away the first time, then once the
  // turning has paused for a moment (the solver needn't run for every move of a fast sequence).
  const first = useRef(true);
  useEffect(() => {
    if (cube.busy) return;
    const f = cube.mine;
    if (first.current) {
      first.current = false;
      ask(f);
      return;
    }
    const id = window.setTimeout(() => ask(f), 350);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cube.mine, cube.busy]);

  const ask = (f: string) => {
    const v = validate(f);
    if (!v.ok) return setHint({ kind: 'error', for: f, message: t('mycube.next.invalid', { reason: v.message }) });
    if (goalReached(f, 'solved')) return setHint({ kind: 'solved', for: f });
    try {
      const first = solveBeginner(f)[0];
      const goal = first && STAGE_GOAL[first.stage];
      if (!first || !goal) return setHint({ kind: 'solved', for: f });
      // Solve only up to the end of that stage, so "Show me" stops where the stage is done.
      const steps = solveBeginner(f, { upTo: goal }).flatMap((s) => s.steps);
      if (!steps.length) return setHint({ kind: 'solved', for: f });
      setHint({ kind: 'next', for: f, stage: first.stage, goal, steps });
    } catch (e) {
      setHint({ kind: 'error', for: f, message: t('mycube.next.failed', { reason: (e as Error).message }) });
    }
  };

  const showMe = (h: Extract<NextHint, { kind: 'next' }>) => {
    const focus = [...new Set(h.steps.flatMap((s) => s.focus ?? []))];
    const p: Pattern = {
      id: `mycube/${h.stage}/${Date.now()}`,
      source: 'builtin',
      stage: h.stage,
      name: stageTitle(h.stage),
      start: h.for,
      goal: h.goal,
      focus,
      steps: h.steps,
      createdAt: new Date().toISOString(),
    };
    cube.loadPattern(p, { on: 'mine' });
    setHint(null);
  };

  const stale = hint !== null && hint.for !== cube.mine;
  const firstStep = hint?.kind === 'next' ? hint.steps[0]! : null;

  return (
    <div className="flex flex-col gap-3" aria-busy={stale || hint === null}>
      <h3 className="font-display text-[17px] font-semibold">{t('mycube.next.button')}</h3>
      {(hint === null || stale) && <Hint>{th('next.checking')}</Hint>}
      {hint && !stale && hint.kind === 'solved' && (
        <div role="status" className="rounded-2xl bg-[var(--surface-2)] p-4">
          <p className="font-display text-[20px] font-semibold text-[var(--ok)]">{t('mycube.next.solved')}</p>
          <Hint>{t('mycube.next.solvedHint')}</Hint>
        </div>
      )}
      {hint && !stale && hint.kind === 'error' && (
        <p role="alert" className="text-[15px] text-[var(--danger)]">
          {hint.message}
        </p>
      )}
      {hint && !stale && hint.kind === 'next' && firstStep && (
        <div role="status" className="flex flex-col gap-2.5 rounded-2xl bg-[var(--surface-2)] p-4">
          <p className="font-display text-[20px] font-semibold">{t('mycube.next.stage', { stage: stageTitle(hint.stage) })}</p>
          <p className="text-[14px] text-[var(--muted)]">{t('mycube.next.stepsLeft', { count: hint.steps.length })}</p>
          <h3 className="text-[16px] font-semibold">
            {t('mycube.next.firstStep', { title: capitalise(resolveText(firstStep.title)) })}
          </h3>
          <p className="text-[15px] leading-relaxed">{resolveText(firstStep.explain)}</p>
          <MoveChips moves={safeMoves(firstStep.moves)} />
          <Button variant="primary" className="mt-1 self-start" onClick={() => showMe(hint)}>
            {t('mycube.next.showMe')}
          </Button>
        </div>
      )}
      {hint && !stale && <p className="text-[13px] text-[var(--muted)]">{th('next.auto')}</p>}
    </div>
  );
}

/** A quiet pointer to Settings → Connect your AI. */
function AskYourAi() {
  const { t } = useTranslation('help');
  return (
    <p className="flex flex-wrap items-center gap-x-1 text-[14px] leading-snug text-[var(--muted)]">
      {t('ai.hint')}
      <button
        type="button"
        onClick={() => showTab('connect')}
        className="-mx-1 inline-flex min-h-11 items-center rounded-lg px-1 font-semibold text-[var(--accent)] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
      >
        {t('ai.link')}
      </button>
    </p>
  );
}

export default function MyCubePanel() {
  const { t } = useTranslation('shell');
  const cube = useCube();
  const [setupOpen, setSetupOpen] = useState(() => takeSetupRequest());
  const guiding = cube.playerTarget === 'mine' && !!cube.player.pattern;
  const setupRef = useRef<HTMLElement>(null);

  // "Copy my cube" from the help chooser: unfold Set up and bring it into view.
  useEffect(() => {
    const on = () => {
      if (takeSetupRequest()) setSetupOpen(true);
    };
    window.addEventListener(SETUP_EVENT, on);
    return () => window.removeEventListener(SETUP_EVENT, on);
  }, []);
  useEffect(() => {
    if (!setupOpen) return;
    // After the mode switch has settled (the sheet resets its scroll when a mode opens).
    const id = window.setTimeout(() => setupRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 300);
    return () => window.clearTimeout(id);
  }, [setupOpen]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <SectionTitle>{t('mycube.title')}</SectionTitle>
        <Hint>{t('mycube.hint')}</Hint>
      </div>

      {guiding ? <Guide /> : <WhatsNext />}

      {!guiding && <HelpEntry onOpen={openHelp} />}

      <section ref={setupRef} className="scroll-mt-3 rounded-2xl border border-[var(--border)]">
        <button
          type="button"
          aria-expanded={setupOpen}
          aria-controls="mycube-setup"
          onClick={() => setSetupOpen((o) => !o)}
          className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 text-left"
        >
          <span className="flex flex-1 flex-col">
            <span className="text-[17px] font-semibold">{t('mycube.setup.title')}</span>
            <span className="text-[14px] text-[var(--muted)]">{t('mycube.setup.hint')}</span>
          </span>
          <ChevronIcon className={`size-5 shrink-0 text-[var(--muted)] transition ${setupOpen ? 'rotate-180' : ''}`} />
        </button>
        {setupOpen && (
          <div id="mycube-setup" className="border-t border-[var(--border)] px-4 pt-4 pb-5">
            <SetupPanel />
          </div>
        )}
      </section>

      <AskYourAi />
    </div>
  );
}
