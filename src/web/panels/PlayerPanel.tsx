// The step player: walk through a loaded pattern move by move or step by step, or try each
// step yourself on the cube. Embedded in Learn and Patterns (no tab of its own any more).
import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { applyMoves, type Facelets } from '@shared/cube';
import { BUILTIN_PATTERNS, type Pattern, patternMoves, patternStart } from '@shared/patterns';
import { useMoveBar } from '../shell/moveBar';
import { useCube } from '../state/cube';
import { usePatterns } from '../state/patterns';
import { useSettings } from '../state/settings';
import {
  Button,
  Icon,
  MoveChip,
  type ChipState,
  Notice,
  SectionTitle,
  Toggle,
  cx,
  usePatternText,
  useStageText,
} from './shared';
import { tryStatus } from './tryStep';

const SPEEDS = [0.5, 1, 1.5, 2] as const;

/** Every intermediate cube state of a pattern: states[i] = after the first i moves. */
function usePatternStates(p: Pattern | null) {
  return useMemo(() => {
    if (!p) return null;
    try {
      const moves = patternMoves(p);
      const states: Facelets[] = [patternStart(p)];
      for (const m of moves) states.push(applyMoves(states[states.length - 1]!, [m]));
      return { moves, states };
    } catch {
      return null;
    }
  }, [p]);
}

export interface PlayerPanelProps {
  /** Shows a back button at the top (and in the "Done!" card) that calls this. */
  onClose?: () => void;
  /** Text of that back button (default "Back"). */
  closeLabel?: string;
  /** Calmer layout for small spaces: the step list and speed sit behind "All steps". */
  compact?: boolean;
  /** Shown between the header and the current step (e.g. "We turned the top first"). */
  notice?: ReactNode;
  /** Main button of the "Done!" card (e.g. "Next stage" in Learn). Default: the next pattern. */
  finishAction?: { label: string; onClick: () => void };
}

export default function PlayerPanel(props: PlayerPanelProps) {
  const { player } = useCube();
  const p = player.pattern;
  const derived = usePatternStates(p);

  if (!p || !derived) return <EmptyPlayer {...props} />;
  return <LoadedPlayer key={`${p.id}/${p.createdAt ?? ''}`} pattern={p} derived={derived} {...props} />;
}

function BackButton({ onClose, label }: { onClose: () => void; label?: string }) {
  const { t } = useTranslation('panels');
  return (
    <button
      type="button"
      onClick={onClose}
      className="-ml-2 inline-flex min-h-11 items-center gap-1 self-start rounded-lg px-2 text-[15px] font-semibold text-[var(--accent)] hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] max-[899px]:order-first"
    >
      <Icon name="prev" className="h-4 w-4" />
      {label ?? t('player.back')}
    </button>
  );
}

function EmptyPlayer({ onClose, closeLabel }: PlayerPanelProps) {
  const { t } = useTranslation('panels');
  return (
    <div className="flex flex-col gap-3 p-4">
      {onClose && <BackButton onClose={onClose} label={closeLabel} />}
      <h2 className="font-display text-[22px] leading-tight font-semibold text-[var(--text)]">{t('player.empty.title')}</h2>
      <p className="text-[15px] leading-relaxed text-[var(--muted)]">{t('player.empty.body')}</p>
    </div>
  );
}

function LoadedPlayer({
  pattern: p,
  derived,
  onClose,
  closeLabel,
  compact,
  notice,
  finishAction,
}: PlayerPanelProps & {
  pattern: Pattern;
  derived: { moves: string[]; states: Facelets[] };
}) {
  const { t } = useTranslation('panels');
  const cube = useCube();
  const { settings, update } = useSettings();
  const patterns = usePatterns();
  const patternText = usePatternText();
  const stageText = useStageText();
  const { player } = cube;
  const { moves, states } = derived;
  const total = moves.length;
  const text = patternText(p);
  const stepStarts = player.stepStarts.length ? player.stepStarts : [0];
  const stepEnd = (s: number) => stepStarts[s + 1] ?? total;

  // The cube no longer matches the player's position ("you left the solution").
  const isDetached = cube.detached && !cube.busy;

  // ---- try it yourself ----
  const [tryOn, setTryOn] = useState(false);
  const [tryStep, setTryStep] = useState(player.stepIndex);
  // Hints: the moves up to (not including) this index are revealed.
  const [revealed, setRevealed] = useState(0);
  const [hintOffPath, setHintOffPath] = useState(false);
  const [showAll, setShowAll] = useState(!compact);
  // While trying a step yourself, borrow the move bar so turning is easy on any screen.
  const { request, setPlayerOpen } = useMoveBar();
  useEffect(() => {
    request(tryOn);
  }, [tryOn, request]);
  useEffect(() => () => request(false), [request]);
  // Tell the shell a player is open: on phones the sheet then starts taller.
  useEffect(() => {
    setPlayerOpen(true);
    return () => setPlayerOpen(false);
  }, [setPlayerOpen]);
  const tryStart = stepStarts[tryStep] ?? 0;
  const tryEnd = stepEnd(tryStep);
  // Judged by the cube alone: any sequence that reaches the end of the step counts.
  const status = tryStatus({
    moves,
    states,
    start: tryStart,
    end: tryEnd,
    facelets: cube.facelets,
    goal: p.goal,
    lastStep: tryStep === p.steps.length - 1,
  });
  const trySolved = tryOn && !cube.busy && status.solved;
  const tryOffPath = tryOn && !cube.busy && !trySolved && status.at === null;

  // Keep the player's index in line once the learner reaches the end of the step their way.
  const syncedRef = useRef(false);
  useEffect(() => {
    if (trySolved && status.exact && player.index !== tryEnd && !syncedRef.current) {
      syncedRef.current = true;
      void cube.goTo(tryEnd);
    }
    if (!trySolved) syncedRef.current = false;
  }, [trySolved, status.exact, player.index, tryEnd, cube]);

  const s0 = (step: number) => stepStarts[step] ?? 0;
  const startTry = async (step: number) => {
    cube.pause();
    setTryStep(step);
    setRevealed(s0(step));
    setHintOffPath(false);
    setTryOn(true);
    const s = stepStarts[step] ?? 0;
    if (player.index !== s || isDetached) await backTo(s);
  };

  /** Put the cube back on the solution at move index `i`, even after leaving it. */
  const backTo = (i: number) => cube.goTo(i); // jumps straight there when detached

  const finished = total > 0 && player.index >= total && !isDetached && !tryOn;
  const stageTitle = stageText(p.stage).title;

  // The next pattern in the same list, for "Next pattern".
  const nextPattern = useMemo(() => {
    if (cube.playerTarget === 'mine') return null; // made for the user's cube as it was
    const list =
      p.source === 'builtin' ? BUILTIN_PATTERNS : p.source === 'ai' ? patterns.ai : patterns.mine;
    const i = list.findIndex((x) => x.id === p.id);
    return i >= 0 ? list[i + 1] ?? null : null;
  }, [p, patterns.ai, patterns.mine, cube.playerTarget]);

  const curStep = tryOn ? tryStep : player.stepIndex;
  const curStart = stepStarts[curStep] ?? 0;
  const curEnd = stepEnd(curStep);
  const curText = text.steps[curStep];
  const stepMoves = moves.slice(curStart, curEnd);
  // While trying, where the learner is on the solution (-1 = off it); otherwise the player's index.
  const pos = tryOn ? (trySolved ? tryEnd : status.at ?? -1) : player.index;
  // Off the solution there is no "next move": ask to start the step again instead.
  const showHint = () => {
    const at = status.at;
    if (at === null) setHintOffPath(true);
    else setRevealed((r) => Math.min(Math.max(r, at) + 1, tryEnd));
  };
  useEffect(() => {
    if (status.at !== null) setHintOffPath(false);
  }, [status.at]);

  const chipState = (abs: number): ChipState => {
    if (tryOn && !(abs < revealed || abs < pos)) return 'hidden';
    if (abs < pos) return 'done';
    if (abs === pos) return 'next';
    return 'todo';
  };

  const cardRef = useRef<HTMLElement>(null);
  const transportRef = useRef<HTMLDivElement>(null);
  const cardMax = useStepCardFit(cardRef, transportRef);

  // The "Done!" card appears at the top: scroll it fully into view, clear of the sticky controls.
  const doneRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = doneRef.current;
    if (!finished || !el) return;
    el.style.scrollMarginTop = '8px';
    el.style.scrollMarginBottom = `${(transportRef.current?.offsetHeight ?? 0) + 8}px`;
    el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [finished]);

  // Keep the current step visible in the step list.
  const listRef = useRef<HTMLOListElement>(null);
  // Only when the step changes, not on mount (StrictMode runs effects twice).
  const lastStep = useRef(curStep);
  useEffect(() => {
    if (lastStep.current === curStep) return;
    lastStep.current = curStep;
    const el = listRef.current?.querySelector<HTMLElement>('[data-current="true"]');
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [curStep]);

  return (
    <div className="flex min-h-full flex-col">
      <div className="flex flex-col gap-4 p-4 pb-2 max-[899px]:gap-3">
        {onClose && <BackButton onClose={onClose} label={closeLabel} />}
        {/* header */}
        <header className={cx(onClose && '-mt-2')}>
          <p className="text-[13px] font-semibold text-[var(--muted)]">{stageTitle}</p>
          <h2 className="font-display text-[22px] leading-tight font-semibold text-balance text-[var(--text)]">
            {text.name}
          </h2>
          {text.description && (
            <p className="mt-1 text-[14px] leading-snug text-[var(--muted)]">{text.description}</p>
          )}
        </header>

        {notice && <div className="max-[899px]:order-first">{notice}</div>}

        {/* Not while trying a step yourself: turning your own way is the point there. */}
        {isDetached && !tryOn && (
          <div className="flex flex-col gap-2 rounded-xl border border-[var(--danger)] bg-[color-mix(in_srgb,var(--danger)_10%,transparent)] p-3">
            <p className="text-[15px] font-semibold text-[var(--text)]">{t('player.detached.title')}</p>
            <p className="text-[14px] leading-snug text-[var(--muted)]">{t('player.detached.body')}</p>
            <Button
              variant="primary"
              className="self-start"
              onClick={() => void backTo(stepStarts[player.stepIndex] ?? 0)}
            >
              {t('player.detached.back')}
            </Button>
          </div>
        )}

        {finished && (
          <div ref={doneRef} className="flex flex-col gap-3 rounded-2xl bg-[color-mix(in_srgb,var(--ok)_16%,var(--surface))] p-4 max-[899px]:order-first">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-[var(--ok)] text-white">
                <Icon name="check" className="h-6 w-6" />
              </span>
              <div>
                <p className="text-lg font-bold text-[var(--text)]">{t('player.done.title')}</p>
                <p className="text-[14px] text-[var(--muted)]">
                  {t('player.done.body', { count: total })}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {finishAction ? (
                <Button variant="primary" onClick={finishAction.onClick}>
                  {finishAction.label}
                  <Icon name="next" className="h-4 w-4" />
                </Button>
              ) : (
                nextPattern && (
                  <Button variant="primary" onClick={() => cube.loadPattern(nextPattern)}>
                    {t('player.done.next')}
                    <Icon name="next" className="h-4 w-4" />
                  </Button>
                )
              )}
              {onClose && (
                <Button variant={nextPattern || finishAction ? 'secondary' : 'primary'} onClick={onClose}>
                  {closeLabel ?? t('player.back')}
                </Button>
              )}
              <Button variant="ghost" onClick={() => cube.replay()}>
                {t('player.done.again')}
              </Button>
            </div>
          </div>
        )}

        {/* current step */}
        {curText && (
          // On phones the panel is short: show the step to do first, above the pattern's name.
          // It never hides behind the player controls: if the sheet is too low for all of it,
          // the card scrolls on its own (see useStepCardFit).
          <section
            aria-live="polite"
                       ref={cardRef}
            style={cardMax ? { maxHeight: cardMax } : undefined}
            className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 max-[899px]:order-first max-[899px]:overflow-y-auto max-[899px]:overscroll-contain"
          >
            <p className="text-[13px] font-semibold text-[var(--muted)]">
              {t('player.stepOf', { n: curStep + 1, total: p.steps.length })}
            </p>
            <h3 className="text-[17px] font-bold text-[var(--text)]">{curText.title}</h3>
            <p className="mt-0.5 text-[15px] leading-snug text-[var(--text)] opacity-85">
              {curText.explain}
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {stepMoves.length === 0 && (
                <span className="text-[14px] text-[var(--muted)]">{t('player.noMoves')}</span>
              )}
              {stepMoves.map((m, i) => {
                const abs = curStart + i;
                return (
                  <MoveChip
                    key={abs}
                    move={m}
                    state={chipState(abs)}
                    label={t('player.moveN', { n: abs + 1 })}
                    onPress={tryOn ? undefined : () => void cube.goTo(abs)}
                  />
                );
              })}
            </div>
            {!tryOn && stepMoves.length > 0 && (
              <p className="mt-2 text-[13px] text-[var(--muted)]">{t('player.chipHint')}</p>
            )}

            {tryOn && (
              <div className="mt-3 flex flex-col gap-2">
                {trySolved ? (
                  <Notice tone="ok">
                    <strong>{t('player.try.success')}</strong>{' '}
                    {status.exact ? t('player.try.successBody') : t('player.try.successGoalBody')}
                  </Notice>
                ) : tryOffPath ? (
                  <p className="text-[14px] leading-snug text-[var(--text)]">{t('player.try.offPath')}</p>
                ) : (
                  <p className="text-[14px] leading-snug text-[var(--muted)]">
                    {t('player.try.instructions')}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {trySolved ? (
                    tryStep + 1 < p.steps.length ? (
                      <Button variant="primary" onClick={() => void startTry(tryStep + 1)}>
                        {t('player.try.nextStep')}
                      </Button>
                    ) : (
                      <Button
                        variant="primary"
                        onClick={() => {
                          setTryOn(false);
                          // Reached the goal another way: put the player at the end ("Done!").
                          if (player.index !== total || !status.exact) void cube.goTo(total);
                        }}
                      >
                        {t('player.try.finish')}
                      </Button>
                    )
                  ) : (
                    <>
                      <Button
                        onClick={showHint}
                        disabled={status.at !== null && revealed >= tryEnd}
                      >
                        {t('player.try.hint')}
                      </Button>
                      <Button variant="ghost" onClick={() => void startTry(tryStep)}>
                        {t('player.try.restart')}
                      </Button>
                    </>
                  )}
                </div>
                {!trySolved && status.at !== null && status.nextMove && revealed > status.at && (
                  <p className="text-[14px] text-[var(--text)]">
                    {t('player.try.nextMoveIs')} <strong className="text-[17px]">{status.nextMove}</strong>
                  </p>
                )}
                {tryOffPath && hintOffPath && (
                  <p className="text-[14px] text-[var(--muted)]">{t('player.try.hintOffPath')}</p>
                )}
              </div>
            )}
          </section>
        )}

        {/* view options */}
        <div className="grid gap-2 sm:grid-cols-2">
          <Toggle
            checked={cube.skeleton}
            onChange={cube.setSkeleton}
            label={t('player.skeleton')}
            hint={t('player.skeletonHint')}
          />
          <Toggle
            checked={tryOn}
            onChange={(v) => (v ? void startTry(player.stepIndex) : setTryOn(false))}
            label={t('player.try.toggle')}
            hint={t('player.try.toggleHint')}
          />
        </div>

        {!showAll && (
          <Button variant="ghost" className="-ml-2 self-start px-2 text-[var(--muted)]" onClick={() => setShowAll(true)} aria-expanded={false}>
            <Icon name="chevron" className="h-4 w-4" />
            {t('player.showAll', { count: p.steps.length })}
          </Button>
        )}

        {showAll && (
        <>
        <div className="flex items-center justify-between gap-3">
          <span className="text-[14px] font-semibold text-[var(--text)]">{t('player.speed')}</span>
          <div role="radiogroup" aria-label={t('player.speed')} className="flex items-center gap-0.5 rounded-lg bg-[var(--surface-2)] p-0.5">
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={settings.speed === s}
                onClick={() => update({ speed: s })}
                className={cx(
                  'h-9 min-w-10 rounded-md px-1.5 text-[13px] font-semibold tabular-nums',
                  'focus-visible:outline-2 focus-visible:outline-[var(--accent)]',
                  settings.speed === s
                    ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
                    : 'text-[var(--muted)]',
                )}
              >
                {t('player.speedValue', { value: s })}
              </button>
            ))}
          </div>
        </div>

        {/* steps */}
        <section>
          <SectionTitle className="mb-1.5">{t('player.steps')}</SectionTitle>
          <ol ref={listRef} className="flex flex-col gap-1">
            {p.steps.map((_, i) => {
              const s = stepStarts[i] ?? 0;
              const e = stepEnd(i);
              const done = player.index >= e && e > s && !isDetached;
              const current = i === curStep;
              const st = text.steps[i]!;
              return (
                <li key={i} data-current={current}>
                  <button
                    type="button"
                    onClick={() => (tryOn ? void startTry(i) : void backTo(s))}
                    className={cx(
                      'flex min-h-11 w-full items-start gap-3 rounded-xl px-2.5 py-2 text-left transition-colors',
                      'focus-visible:outline-2 focus-visible:outline-[var(--accent)]',
                      current
                        ? 'bg-[color-mix(in_srgb,var(--accent)_14%,transparent)]'
                        : 'hover:bg-[var(--surface-2)]',
                    )}
                  >
                    <span
                      className={cx(
                        'mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[12px] font-bold',
                        done && 'bg-[var(--ok)] text-white',
                        !done && current && 'bg-[var(--accent)] text-[var(--accent-text)]',
                        !done && !current && 'bg-[var(--surface-2)] text-[var(--muted)]',
                      )}
                    >
                      {done ? <Icon name="check" className="h-3.5 w-3.5" /> : i + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-semibold text-[var(--text)]">
                        {st.title}
                      </span>
                      <span className="block truncate text-[13px] text-[var(--muted)]">
                        {st.explain}
                      </span>
                    </span>
                    <span className="mt-0.5 shrink-0 text-[12px] tabular-nums text-[var(--muted)]">
                      {t('player.movesShort', { count: e - s })}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
        </>
        )}
      </div>

      {/* transport — sticks to the bottom, in thumb reach. Hidden while trying a step yourself
          (it would all be disabled then), which leaves room for the move bar's step text. */}
      {!tryOn && (
      <div ref={transportRef} className="sticky bottom-0 mt-auto border-t border-[var(--border)] bg-[var(--surface)]/95 px-4 pt-0.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <Scrubber
              total={total}
              index={player.index}
              stepStarts={stepStarts}
              onChange={(i) => void cube.goTo(i)}
              label={t('player.scrubber')}
              disabled={tryOn}
            />
          </div>
          <span className="shrink-0 text-[13px] tabular-nums text-[var(--muted)]">
            {t('player.progress', { index: player.index, total })}
          </span>
        </div>
        <div className="flex items-center justify-between gap-1">
          <TransportButton label={t('player.stepBack')} icon="stepPrev" onClick={() => void cube.stepBack()} disabled={tryOn || player.index === 0} />
          <TransportButton label={t('player.moveBack')} icon="prev" onClick={() => void cube.moveBack()} disabled={tryOn || player.index === 0} />
          <button
            type="button"
            aria-label={player.playing ? t('player.pause') : t('player.play')}
            onClick={() => {
              if (player.playing) cube.pause();
              else if (player.index >= total) void cube.goTo(0).then(() => cube.play());
              else cube.play();
            }}
            disabled={tryOn || total === 0}
            className="grid h-12 w-12 place-items-center rounded-full bg-[var(--accent)] text-[var(--accent-text)] shadow-md transition-[filter] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-40"
          >
            <Icon name={player.playing ? 'pause' : 'play'} className="h-7 w-7" />
          </button>
          <TransportButton label={t('player.moveForward')} icon="next" onClick={() => void cube.moveForward()} disabled={tryOn || player.index >= total} />
          <TransportButton label={t('player.stepForward')} icon="stepNext" onClick={() => void cube.stepForward()} disabled={tryOn || player.index >= total} />
        </div>
      </div>
      )}
    </div>
  );
}

/**
 * In the phone bottom sheet, the tallest the current-step card may be so that, with the sheet
 * scrolled to the top, all of it sits above the sticky player controls. null elsewhere.
 */
function useStepCardFit(
  cardRef: RefObject<HTMLElement | null>,
  transportRef: RefObject<HTMLElement | null>,
): number | null {
  const [max, setMax] = useState<number | null>(null);
  useLayoutEffect(() => {
    const card = cardRef.current;
    const sheet = card?.closest<HTMLElement>('[data-sheet-body]');
    if (!card || !sheet) {
      setMax(null);
      return;
    }
    const measure = () => {
      // Card top within the sheet's content, independent of how far the sheet is scrolled.
      const top = card.getBoundingClientRect().top - sheet.getBoundingClientRect().top + sheet.scrollTop;
      const controls = transportRef.current?.offsetHeight ?? 0;
      setMax(Math.max(96, Math.floor(sheet.clientHeight - top - controls - 8)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(sheet);
    if (card.parentElement) ro.observe(card.parentElement);
    if (transportRef.current) ro.observe(transportRef.current);
    return () => ro.disconnect();
  });
  return max;
}

function TransportButton({
  label,
  icon,
  onClick,
  disabled,
}: {
  label: string;
  icon: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="grid h-11 w-11 place-items-center rounded-full text-[var(--text)] transition-colors hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] disabled:opacity-30"
    >
      <Icon name={icon} className="h-6 w-6" />
    </button>
  );
}

/** Range input over the whole pattern, with a tick at the start of every step. */
function Scrubber({
  total,
  index,
  stepStarts,
  onChange,
  label,
  disabled,
}: {
  total: number;
  index: number;
  stepStarts: number[];
  onChange: (i: number) => void;
  label: string;
  disabled?: boolean;
}) {
  const pct = (i: number) => (total === 0 ? 0 : (i / total) * 100);
  return (
    <div className="relative h-9">
      <div className="pointer-events-none absolute inset-x-[11px] top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-[var(--surface-2)]">
        <div
          className="h-full rounded-full bg-[var(--accent)]"
          style={{ width: `${pct(index)}%` }}
        />
        {stepStarts.slice(1).map((s) => (
          <span
            key={s}
            className="absolute top-1/2 h-3 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded bg-[var(--muted)]"
            style={{ left: `${pct(s)}%` }}
          />
        ))}
      </div>
      <input
        type="range"
        min={0}
        max={total}
        step={1}
        value={index}
        disabled={disabled}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
        className="cc-scrubber absolute inset-0 h-full w-full cursor-pointer appearance-none bg-transparent disabled:cursor-default disabled:opacity-50"
      />
      <style>{`
        .cc-scrubber::-webkit-slider-runnable-track{background:transparent;height:100%}
        .cc-scrubber::-moz-range-track{background:transparent}
        .cc-scrubber::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:22px;height:22px;margin-top:calc((2.25rem - 22px)/2);border-radius:999px;background:var(--surface);border:3px solid var(--accent);box-shadow:0 1px 3px rgb(0 0 0/.25)}
        .cc-scrubber::-moz-range-thumb{width:16px;height:16px;border-radius:999px;background:var(--surface);border:3px solid var(--accent)}
        .cc-scrubber:focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-radius:12px}
      `}</style>
    </div>
  );
}
