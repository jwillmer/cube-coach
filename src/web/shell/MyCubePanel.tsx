// My cube: mirror the cube in your hand, see what the beginner's method does next, and follow
// it in the standard player. The set-up tools (copy your real cube, scramble, reset, share)
// sit in a collapsible section.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SOLVED, applyMoves, parseMoves, randomScramble } from '@shared/cube';
import type { Stage } from '@shared/patterns';
import { stageContent } from '@shared/content/content';
import { HelpEntry } from '../panels/help/Chooser';
import { SETUP_EVENT, openHelp, takeSetupRequest } from '../panels/help/nav';
import { nextForCube, nextStepPattern } from '../panels/myCube';
import PlayerPanel from '../panels/PlayerPanel';
import { Notice, showTab, useScrollTopOn } from '../panels/shared';
import { useCube } from '../state/cube';
import { useSettings } from '../state/settings';
import { useBackLayer } from './backNav';
import History from './History';
import { SolvedScore } from './ScoreLine';
import SetupPanel from './SetupPanel';
import { Button, ChevronIcon, Hint, SectionTitle } from './ui';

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

function MoveChips({ moves }: { moves: string[] }) {
  const { t } = useTranslation('shell');
  const { setHighlightMove } = useCube();
  useEffect(() => () => setHighlightMove(null), [setHighlightMove]);
  return (
    <ol aria-label={t('mycube.next.moves')} className="flex flex-wrap gap-1.5">
      {moves.map((m, i) => (
        <li
          key={i}
          onPointerEnter={(e) => e.pointerType === 'mouse' && setHighlightMove(m)}
          onPointerLeave={() => setHighlightMove(null)}
          className="flex h-10 min-w-10 items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-2 font-display text-[17px] font-semibold text-[var(--text)]"
        >
          {m}
        </li>
      ))}
    </ol>
  );
}

/**
 * "What's next?" for the user's cube. Worked out right away on every change (the solver takes
 * a few milliseconds), so there is never a stale or "working it out" state to show.
 */
function WhatsNext({ onCopy }: { onCopy: () => void }) {
  const { t } = useTranslation('shell');
  const { t: th } = useTranslation('help');
  const { resolveText } = useSettings();
  const stageTitle = useStageTitle();
  const cube = useCube();
  const mine = cube.mine;
  // The solver writes its step texts in the current language: redo them on a language switch.
  const next = useMemo(() => nextForCube(mine), [mine, resolveText]);
  const [mixing, setMixing] = useState(false);

  const showMe = () => {
    if (next.kind !== 'next') return;
    cube.loadPattern(nextStepPattern(mine, next, { name: t('mycube.player.name') }), { on: 'mine' });
  };

  const scramble = async () => {
    setMixing(true);
    try {
      const s = await randomScramble();
      if (cube.playerTarget === 'mine') cube.clearPattern();
      cube.setCube('mine', applyMoves(SOLVED, parseMoves(s)));
    } catch {
      // No scramble this time: the cube stays solved.
    } finally {
      setMixing(false);
    }
  };

  const firstStep = next.kind === 'next' ? next.steps[0]! : null;

  return (
    <section aria-labelledby="mycube-next" className="flex flex-col gap-3">
      <h3 id="mycube-next" className="font-display text-[17px] font-semibold">
        {t('mycube.next.title')}
      </h3>
      {next.kind === 'solved' && (
        <div role="status" className="flex flex-col gap-3 rounded-2xl bg-[color-mix(in_srgb,var(--ok)_14%,var(--surface))] p-4">
          <div className="flex flex-col gap-1">
            <p className="font-display text-[20px] font-semibold text-[color-mix(in_srgb,var(--ok)_75%,var(--text))]">{t('mycube.next.solved')}</p>
            <p className="text-[15px] leading-relaxed text-[var(--text)]">{t('mycube.next.solvedHint')}</p>
          </div>
          <SolvedScore />
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => void scramble()} disabled={mixing}>
              {mixing ? t('mycube.next.scrambling') : t('mycube.next.scramble')}
            </Button>
            <Button onClick={onCopy}>{t('mycube.next.copy')}</Button>
          </div>
          <button
            type="button"
            className="self-start text-[15px] font-semibold text-[var(--accent)] underline-offset-4 hover:underline"
            onClick={() => cube.setMode('learn')}
          >
            {t('mycube.next.learn')}
          </button>
        </div>
      )}
      {(next.kind === 'invalid' || next.kind === 'failed') && (
        <div role="alert" className="flex flex-col gap-3 rounded-2xl bg-[var(--surface-2)] p-4">
          <p className="text-[15px] leading-relaxed text-[var(--text)]">
            {next.kind === 'invalid' ? t('mycube.next.invalid', { reason: next.reason }) : t('mycube.next.failed', { reason: next.reason })}
          </p>
          <Button className="self-start" onClick={onCopy}>
            {t('mycube.next.copy')}
          </Button>
        </div>
      )}
      {next.kind === 'next' && firstStep && (
        <div role="status" className="flex flex-col gap-2.5 rounded-2xl bg-[var(--surface-2)] p-4">
          <div className="flex flex-col gap-0.5">
            <p className="font-display text-[20px] font-semibold">{t('mycube.next.stage', { stage: stageTitle(next.stage) })}</p>
            <p className="text-[14px] text-[var(--muted)]">{t('mycube.next.stepsLeft', { count: next.steps.length })}</p>
          </div>
          <h4 className="text-[16px] font-semibold">
            {t('mycube.next.firstStep', { title: capitalise(resolveText(firstStep.title)) })}
          </h4>
          <p className="text-[15px] leading-relaxed">{resolveText(firstStep.explain)}</p>
          <MoveChips moves={safeMoves(firstStep.moves)} />
          <Button variant="primary" className="mt-1 self-start" onClick={showMe}>
            {t('mycube.next.showMe')}
          </Button>
        </div>
      )}
      {next.kind === 'next' && <p className="text-[13px] text-[var(--muted)]">{th('next.auto')}</p>}
    </section>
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
  const [scrollTick, setScrollTick] = useState(() => (setupOpen ? 1 : 0));
  const setupRef = useRef<HTMLElement>(null);
  // The copy flow shows its paint preview on the cube; while it runs, only the copy is shown.
  const copying = cube.preview !== null;
  const guiding = cube.playerTarget === 'mine' && !!cube.player.pattern;
  const { clearPattern } = cube;

  /** Leave the player (the cube stays where it is) and let "What's next?" work it out afresh. */
  const closePlayer = useCallback(() => clearPattern(), [clearPattern]);

  /** Unfold Set up and bring it into view. A pattern being followed gives way to it. */
  const openSetup = useCallback(() => {
    if (guiding) clearPattern();
    setSetupOpen(true);
    setScrollTick((n) => n + 1);
  }, [guiding, clearPattern]);

  // "Copy my cube" from the help chooser — asked before this panel opened…
  const askedOnOpen = useRef(setupOpen);
  useEffect(() => {
    if (askedOnOpen.current && guiding) clearPattern();
    askedOnOpen.current = false;
  }, [guiding, clearPattern]);
  // …or while it is open.
  useEffect(() => {
    const on = () => {
      if (takeSetupRequest()) openSetup();
    };
    window.addEventListener(SETUP_EVENT, on);
    return () => window.removeEventListener(SETUP_EVENT, on);
  }, [openSetup]);
  useEffect(() => {
    if (!scrollTick) return;
    // After the mode switch has settled (the sheet resets its scroll when a mode opens).
    const id = window.setTimeout(() => setupRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 300);
    return () => window.clearTimeout(id);
  }, [scrollTick]);

  // Copying replaces the cube: a pattern still loaded on it no longer applies. Nothing comes back.
  useEffect(() => {
    if (copying && guiding) clearPattern();
  }, [copying, guiding, clearPattern]);

  useBackLayer(guiding && !copying, closePlayer);
  const topRef = useScrollTopOn(guiding && !copying);

  if (guiding && !copying) {
    return (
      <div ref={topRef} className="min-h-full scroll-mt-0">
        <PlayerPanel
          compact
          onClose={closePlayer}
          closeLabel={t('mycube.player.back')}
          notice={<Notice tone="muted">{t('mycube.player.notice')}</Notice>}
          finishAction={{ label: t('mycube.player.whatsNext'), onClick: closePlayer }}
        />
      </div>
    );
  }

  return (
    <div ref={topRef} className="flex scroll-mt-3 flex-col gap-5">
      <div className="flex flex-col gap-1">
        <SectionTitle>{t('mycube.title')}</SectionTitle>
        <Hint>{copying ? t('mycube.copyingHint') : t('mycube.hint')}</Hint>
      </div>

      {!copying && <History />}

      {!copying && <WhatsNext onCopy={openSetup} />}

      {!copying && <HelpEntry onOpen={openHelp} />}

      <section ref={setupRef} className="scroll-mt-3 rounded-2xl border border-[var(--border)]">
        <button
          type="button"
          aria-expanded={setupOpen || copying}
          aria-controls="mycube-setup"
          disabled={copying}
          onClick={() => setSetupOpen((o) => !o)}
          className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 text-left"
        >
          <span className="flex flex-1 flex-col">
            <span className="text-[17px] font-semibold">{t('mycube.setup.title')}</span>
            <span className="text-[14px] text-[var(--muted)]">{t('mycube.setup.hint')}</span>
          </span>
          {!copying && (
            <ChevronIcon className={`size-5 shrink-0 text-[var(--muted)] transition ${setupOpen ? 'rotate-180' : ''}`} />
          )}
        </button>
        {(setupOpen || copying) && (
          <div id="mycube-setup" className="border-t border-[var(--border)] px-4 pt-4 pb-5">
            <SetupPanel />
          </div>
        )}
      </section>

      {!copying && <AskYourAi />}
    </div>
  );
}
