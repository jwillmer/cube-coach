// Patterns mode: the library (built-in by stage, AI, your own) and, once one is picked, the
// player for it. Patterns play on the example cube or — if they fit — on the user's own cube.
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BUILTIN_PATTERNS, type Pattern, type PatternFit, STAGES, patternMoves } from '@shared/patterns';
import type { CubeTarget } from '../state/types';
import { useBackLayer } from '../shell/backNav';
import { patternShareUrl, useCube } from '../state/cube';
import { usePatterns } from '../state/patterns';
import PlayerPanel from './PlayerPanel';
import { SOLVER_PREFIX, baseId, useMyCube } from './myCube';
import { Button, Icon, Notice, cx, learnLoaded, showTab, usePatternText, useScrollTopOn, useStageText } from './shared';
import Chooser, { HelpEntry, resetChooser } from './help/Chooser';
import { PatternThumb } from './help/CubeThumb';
import { HELP_EVENT, openMyCubeSetup, takeHelpRequest } from './help/nav';

type Tab = 'builtin' | 'ai' | 'mine';
type View = 'list' | 'player' | 'mismatch' | 'help';

function moveCount(p: Pattern): number {
  try {
    return patternMoves(p).length;
  } catch {
    return 0;
  }
}

/** Where the panel was left (kept while the page is open, so switching modes comes back here). */
const memory: {
  lastId?: string;
  view?: View;
  tab?: Tab;
  sel?: Pattern | null;
  mismatch?: PatternFit | null;
  preTurn?: string;
  /** The player / "doesn't fit" card was opened from the "What's wrong?" chooser: back returns there. */
  fromHelp?: boolean;
  /** The chooser was opened from My cube: closing it returns there. */
  helpFromMine?: boolean;
} = {};

/** Patterns loaded by Learn ("Show me", "Watch it first") belong to Learn's own player. */
const fromLearn = (id: string) => id.startsWith('learn/') || id === learnLoaded.id;

export default function PatternsPanel() {
  const { t } = useTranslation('panels');
  const cube = useCube();
  const patterns = usePatterns();
  const my = useMyCube();
  const { player, target } = cube;
  const loadedId = player.pattern?.id;

  const findBase = (id: string): Pattern | null => {
    const b = baseId(id);
    return [...BUILTIN_PATTERNS, ...patterns.ai, ...patterns.mine].find((x) => x.id === b) ?? null;
  };

  const [view, setView] = useState<View>(() =>
    takeHelpRequest()
      ? (resetChooser(), (memory.helpFromMine = true), 'help')
      : memory.view === 'player' && player.pattern && fromLearn(player.pattern.id)
      ? 'list'
      : memory.view ?? (player.pattern && !fromLearn(player.pattern.id) ? 'player' : 'list'),
  );
  const [sel, setSel] = useState<Pattern | null>(
    memory.sel !== undefined ? memory.sel : player.pattern ? findBase(player.pattern.id) ?? player.pattern : null,
  );
  const [mismatch, setMismatch] = useState<PatternFit | null>(memory.mismatch ?? null);
  const [preTurn, setPreTurn] = useState(memory.preTurn ?? '');
  const [error, setError] = useState<string | null>(null);
  const [fromHelp, setFromHelp] = useState(memory.fromHelp ?? false);
  Object.assign(memory, { view, sel, mismatch, preTurn, fromHelp });

  // "What's wrong with your cube?" asked for from elsewhere (My cube) while this panel is open.
  useEffect(() => {
    const on = () => {
      if (!takeHelpRequest()) return;
      resetChooser();
      memory.helpFromMine = true;
      setError(null);
      setFromHelp(false);
      setView('help');
    };
    window.addEventListener(HELP_EVENT, on);
    return () => window.removeEventListener(HELP_EVENT, on);
  }, []);

  // A pattern loaded from elsewhere (your AI, a share link, "Play it" after recording) opens
  // the player, on the cube it was loaded on.
  useEffect(() => {
    if (loadedId === memory.lastId) return;
    memory.lastId = loadedId;
    if (!loadedId || !player.pattern || fromLearn(loadedId)) return;
    if (!loadedId.startsWith(SOLVER_PREFIX)) setSel(findBase(loadedId) ?? player.pattern);
    if (!loadedId.endsWith('~mine')) setPreTurn('');
    setMismatch(null);
    setView('player');
    if (cube.playerTarget && cube.playerTarget !== target) cube.setTarget(cube.playerTarget);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedId]);

  /** Show `p` on the user's cube if it fits, otherwise say why. */
  const openOnMine = (p: Pattern) => {
    const f = my.fit(p);
    if (f.ok) {
      setPreTurn(f.preTurn ?? '');
      setMismatch(null);
      my.loadOnMine(p, f.preTurn ?? '', f.postTurn ?? '');
      setView('player');
    } else {
      cube.clearPattern();
      setMismatch(f);
      setView('mismatch');
    }
  };

  const open = (p: Pattern) => {
    setSel(p);
    setError(null);
    setFromHelp(false);
    if (target === 'mine') openOnMine(p);
    else {
      setPreTurn('');
      setMismatch(null);
      cube.loadPattern(p);
      setView('player');
    }
  };

  const switchTarget = (to: CubeTarget) => {
    setError(null);
    if (to === target && view !== 'mismatch') return;
    cube.setTarget(to);
    if (view === 'list' || !sel) return;
    if (to === 'mine') openOnMine(sel);
    else {
      setPreTurn('');
      setMismatch(null);
      cube.loadPattern(sel);
      setView('player');
    }
  };

  const nextStep = () => {
    const err = my.loadNextStep();
    if (err) setError(err);
    else {
      setError(null);
      setPreTurn('');
      setMismatch(null);
      setView('player');
    }
  };

  const toList = () => {
    setView(fromHelp && view !== 'help' ? 'help' : 'list');
    if (view === 'help') {
      setFromHelp(false);
      if (memory.helpFromMine) {
        // This panel unmounts before it re-renders: remember the list for next time.
        memory.view = 'list';
        memory.fromHelp = false;
        showTab('mycube');
      }
      memory.helpFromMine = false;
    }
    setError(null);
  };

  const openHelpView = () => {
    resetChooser();
    memory.helpFromMine = false;
    setError(null);
    setView('help');
  };

  /** Play a pattern that fits on the user's cube (switching the panel to My cube). */
  const playOnMine = (p: Pattern) => {
    setSel(p);
    setError(null);
    setFromHelp(false);
    if (target !== 'mine') cube.setTarget('mine');
    openOnMine(p);
  };

  // Phone Back: from the player or the "doesn't fit" card back to the list (or the chooser).
  // (Two layers, so returning from the player to the chooser opens a fresh one for the chooser.)
  // (The chooser's own layer lives in Chooser, below its question layers.)
  useBackLayer(view !== 'list' && view !== 'help', toList);
  const topRef = useScrollTopOn(view);

  if (view === 'player' && player.pattern) {
    const onMine = cube.playerTarget === 'mine';
    const isNext = player.pattern.id.startsWith(SOLVER_PREFIX);
    const notice: ReactNode =
      onMine && (preTurn || isNext) ? (
        <Notice tone="muted">{isNext ? t('fit.nextNotice') : t('fit.preTurnNotice', { move: preTurn })}</Notice>
      ) : null;
    return (
      <div ref={topRef} className="flex min-h-full scroll-mt-0 flex-col">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
          <BackToList onClick={toList} toHelp={fromHelp} />
          <TargetSwitch value={target} onChange={switchTarget} small />
        </div>
        <PlayerPanel notice={notice} />
      </div>
    );
  }

  if (view === 'mismatch' && mismatch && sel) {
    return (
      <div ref={topRef} className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <BackToList onClick={toList} toHelp={fromHelp} />
          <TargetSwitch value={target} onChange={switchTarget} small />
        </div>
        <MismatchCard
          pattern={sel}
          reason={my.reasonText(mismatch)}
          invalid={mismatch.code === 'invalid-cube'}
          error={error}
          onNextStep={nextStep}
          onExample={() => switchTarget('example')}
        />
      </div>
    );
  }

  if (view === 'help') {
    return (
      <div ref={topRef}>
        <Chooser
          onClose={toList}
          error={error}
          onWatch={(p) => {
            setFromHelp(true);
            setSel(p);
            setError(null);
            setPreTurn('');
            setMismatch(null);
            if (target !== 'example') cube.setTarget('example');
            cube.loadPattern(p);
            setView('player');
          }}
          onCopyMine={openMyCubeSetup}
          onShowMine={(candidates) => {
            // A pattern of this symptom that fits the user's cube; otherwise the solver's next step.
            const fitting = candidates.find((p) => my.fit(p).ok);
            if (fitting) {
              playOnMine(fitting);
              setFromHelp(true);
              return;
            }
            const err = my.loadNextStep();
            if (err) return setError(err);
            setFromHelp(true);
            setError(null);
            setPreTurn('');
            setMismatch(null);
            if (target !== 'mine') cube.setTarget('mine');
            setView('player');
          }}
        />
      </div>
    );
  }

  return (
    <div ref={topRef}>
    <Library
      target={target}
      onTarget={switchTarget}
      onOpen={open}
      onPlayOnMine={playOnMine}
      onHelp={openHelpView}
      onNextStep={nextStep}
      error={error}
      fit={my.fit}
    />
    </div>
  );
}

function BackToList({ onClick, toHelp }: { onClick: () => void; toHelp?: boolean }) {
  const { t } = useTranslation('panels');
  const { t: th } = useTranslation('help');
  return (
    <button
      type="button"
      onClick={onClick}
      className="-ml-2 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-[15px] font-semibold text-[var(--accent)] hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
    >
      <Icon name="prev" className="h-4 w-4" />
      {toHelp ? th('chooser.back') : t('patterns.allPatterns')}
    </button>
  );
}

/**
 * "Show on: Example cube | Your cube" — which cube the patterns play on. `showLabel` puts the
 * "Show on" label beside it (the list header has room); without it, a small switch uses the short
 * words ("Example | Your cube") so it fits beside "All patterns" on a phone.
 */
function TargetSwitch({
  value,
  onChange,
  small,
  showLabel,
}: {
  value: CubeTarget;
  onChange: (t: CubeTarget) => void;
  small?: boolean;
  showLabel?: boolean;
}) {
  const { t } = useTranslation('panels');
  const group = (
    <div
      role="radiogroup"
      aria-label={t('patterns.target.label')}
      className={cx(
        'grid grid-cols-2 gap-1 rounded-xl bg-[var(--surface-2)] p-1',
        small && (showLabel ? 'w-[200px] max-w-full' : 'w-[176px] max-w-full'),
      )}
    >
      {(['example', 'mine'] as const).map((x) => (
        <button
          key={x}
          type="button"
          role="radio"
          aria-checked={value === x}
          onClick={() => onChange(x)}
          className={cx(
            'rounded-lg px-1.5 leading-tight font-semibold whitespace-nowrap transition-colors',
            small ? 'min-h-10 text-[13px]' : 'min-h-11 text-[15px]',
            'focus-visible:outline-2 focus-visible:outline-[var(--accent)]',
            value === x
              ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
              : 'text-[var(--muted)] hover:text-[var(--text)]',
          )}
        >
          {/* Beside "All patterns" there's only room for the short words. */}
          {t(showLabel || !small ? `patterns.target.${x}` : `patterns.target.${x}Short`)}
        </button>
      ))}
    </div>
  );
  if (!showLabel) return <div className="ml-auto">{group}</div>;
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span aria-hidden className="shrink-0 text-[13px] font-semibold text-[var(--muted)]">
        {t('patterns.target.label')}
      </span>
      {group}
    </div>
  );
}

function MismatchCard({
  pattern,
  reason,
  invalid,
  error,
  onNextStep,
  onExample,
}: {
  pattern: Pattern;
  reason: string;
  invalid: boolean;
  error: string | null;
  onNextStep: () => void;
  onExample: () => void;
}) {
  const { t } = useTranslation('panels');
  const cube = useCube();
  const name = usePatternText()(pattern).name;
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <div>
        <p className="text-[13px] font-semibold text-[var(--muted)]">{name}</p>
        <h2 className="font-display text-[20px] leading-tight font-semibold text-[var(--text)]">{t('fit.title')}</h2>
      </div>
      <p className="text-[15px] leading-relaxed text-[var(--text)]">{reason}</p>
      {error && <Notice tone="danger">{error}</Notice>}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {invalid ? (
          <Button variant="primary" onClick={() => cube.setMode('mycube')}>
            {t('fit.setUp')}
          </Button>
        ) : (
          <Button variant="primary" onClick={onNextStep}>
            {t('fit.nextStep')}
          </Button>
        )}
        <Button onClick={onExample}>{t('fit.backToExample')}</Button>
      </div>
    </section>
  );
}

function Library({
  target,
  onTarget,
  onOpen,
  onPlayOnMine,
  onHelp,
  onNextStep,
  error,
  fit,
}: {
  target: CubeTarget;
  onTarget: (t: CubeTarget) => void;
  onOpen: (p: Pattern) => void;
  onPlayOnMine: (p: Pattern) => void;
  onHelp: () => void;
  onNextStep: () => void;
  error: string | null;
  fit: (p: Pattern) => PatternFit;
}) {
  const { t } = useTranslation('panels');
  const { t: th } = useTranslation('help');
  const patterns = usePatterns();
  const stageText = useStageText();
  const [tab, setTab] = useState<Tab>(memory.tab ?? 'builtin');
  memory.tab = tab;
  const [notice, setNotice] = useState<{ tone: 'ok' | 'danger'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const onMine = target === 'mine';

  // Which patterns fit the user's cube right now (shown pinned on top, whichever cube is picked).
  const fitting = useMemo(
    () => [...BUILTIN_PATTERNS, ...patterns.ai, ...patterns.mine].filter((p) => fit(p).ok),
    [fit, patterns.ai, patterns.mine],
  );
  const fits = useMemo(() => new Set(onMine ? fitting.map((p) => p.id) : []), [fitting, onMine]);

  const sortFits = (list: Pattern[]) =>
    onMine ? [...list].sort((a, b) => Number(fits.has(b.id)) - Number(fits.has(a.id))) : list;

  const groups = useMemo(
    () =>
      STAGES.map((stage) => ({
        stage,
        items: sortFits(BUILTIN_PATTERNS.filter((p) => p.stage === stage)),
      })).filter((g) => g.items.length > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fits, onMine],
  );

  const list = sortFits(tab === 'ai' ? patterns.ai : tab === 'mine' ? patterns.mine : []);

  const exportFile = () => {
    const blob = new Blob([patterns.exportJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cube-coach-patterns-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const importFile = async (file: File) => {
    try {
      const res = patterns.importJson(await file.text());
      if (res.errors.length && res.added === 0) {
        setNotice({ tone: 'danger', text: t('library.importFailed', { reason: res.errors[0] }) });
      } else {
        setNotice({
          tone: res.errors.length ? 'danger' : 'ok',
          text:
            t('library.imported', { count: res.added }) +
            (res.errors.length ? ' ' + t('library.importSkipped', { count: res.errors.length }) : ''),
        });
      }
    } catch (e) {
      setNotice({ tone: 'danger', text: t('library.importFailed', { reason: (e as Error).message }) });
    }
  };

  const share = async (p: Pattern) => {
    const url = patternShareUrl(p);
    try {
      await navigator.clipboard.writeText(url);
      setNotice({ tone: 'ok', text: t('library.shareCopied') });
    } catch {
      window.prompt(t('library.shareManual'), url);
    }
  };

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: 'builtin', label: t('library.tabs.builtin'), count: BUILTIN_PATTERNS.length },
    { id: 'ai', label: t('library.tabs.ai'), count: patterns.ai.length },
    { id: 'mine', label: t('library.tabs.mine'), count: patterns.mine.length },
  ];

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="font-display text-[22px] leading-tight font-semibold text-[var(--text)]">{t('library.title')}</h2>
        <TargetSwitch value={target} onChange={onTarget} small showLabel />
      </div>
      <p className="-mt-1 text-[14px] leading-snug text-[var(--muted)]">
        {onMine
          ? fits.size > 0
            ? t('patterns.mineIntro', { count: fits.size })
            : t('patterns.mineNone')
          : t('patterns.exampleIntro')}
      </p>
      {onMine && fits.size === 0 && (
        <Button variant="primary" className="self-start" onClick={onNextStep}>
          {t('fit.nextStep')}
        </Button>
      )}
      {error && <Notice tone="danger">{error}</Notice>}

      {fitting.length > 0 && (
        <section
          aria-labelledby="fits-now-title"
          className="rounded-2xl border border-[color-mix(in_srgb,var(--ok)_45%,var(--border))] bg-[color-mix(in_srgb,var(--ok)_7%,var(--surface))] p-2.5"
        >
          <h3 id="fits-now-title" className="mb-2 flex items-center gap-1.5 px-0.5 text-[15px] font-bold text-[var(--text)]">
            <Icon name="check" className="h-4 w-4 text-[var(--ok)]" />
            {th('fitsNow.title')}
          </h3>
          <ul className="flex flex-col gap-2">
            {fitting.map((p) => (
              <PatternCard
                key={p.id}
                pattern={p}
                onPlay={() => onPlayOnMine(p)}
                playLabel={th('fitsNow.play')}
              />
            ))}
          </ul>
        </section>
      )}

      <HelpEntry onOpen={onHelp} />

      <div role="tablist" aria-label={t('library.title')} className="grid grid-cols-3 gap-1 border-b border-[var(--border)]">
        {tabs.map((x) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={tab === x.id}
            onClick={() => {
              setTab(x.id);
              setNotice(null);
            }}
            className={cx(
              '-mb-px min-h-11 border-b-2 px-2 text-[15px] font-semibold transition-colors',
              'focus-visible:outline-2 focus-visible:outline-[var(--accent)]',
              tab === x.id
                ? 'border-[var(--accent)] text-[var(--text)]'
                : 'border-transparent text-[var(--muted)] hover:text-[var(--text)]',
            )}
          >
            {x.label}
            {x.count > 0 && (
              <span className="ml-1.5 text-[12px] font-medium tabular-nums text-[var(--muted)]">{x.count}</span>
            )}
          </button>
        ))}
      </div>

      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}

      {tab === 'builtin' && (
        <div className="flex flex-col gap-5">
          {groups.length === 0 && <Notice tone="muted">{t('library.builtinEmpty')}</Notice>}
          {groups.map((g) => (
            <section key={g.stage}>
              <h3 className="mb-2 text-[15px] font-bold text-[var(--text)]">{stageText(g.stage).title}</h3>
              <ul className="flex flex-col gap-2">
                {g.items.map((p) => (
                  <PatternCard key={p.id} pattern={p} fits={fits.has(p.id)} onPlay={() => onOpen(p)} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {tab !== 'builtin' && (
        <>
          <p className="text-[14px] leading-snug text-[var(--muted)]">
            {tab === 'ai' ? t('library.aiIntro') : t('library.mineIntro')}
          </p>
          {list.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border)] p-4">
              <p className="text-[15px] font-semibold text-[var(--text)]">
                {tab === 'ai' ? t('library.aiEmpty') : t('library.mineEmpty')}
              </p>
              <p className="mt-1 text-[14px] leading-snug text-[var(--muted)]">
                {tab === 'ai' ? t('library.aiEmptyBody') : t('library.mineEmptyBody')}
              </p>
              <Button variant="primary" className="mt-3" onClick={() => showTab(tab === 'mine' ? 'mine' : 'connect')}>
                {tab === 'mine' ? t('library.recordOwn') : t('library.connectAi')}
              </Button>
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {list.map((p) => (
                <PatternCard
                  key={p.id}
                  pattern={p}
                  fits={fits.has(p.id)}
                  onPlay={() => onOpen(p)}
                  onShare={() => void share(p)}
                  onDelete={() => {
                    if (window.confirm(t('library.deleteConfirm', { name: p.name }))) patterns.remove(p.id);
                  }}
                />
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2 border-t border-[var(--border)] pt-3">
            <Button onClick={() => fileRef.current?.click()}>{t('library.import')}</Button>
            <Button onClick={exportFile} disabled={patterns.ai.length + patterns.mine.length === 0}>
              {t('library.export')}
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importFile(f);
                e.target.value = '';
              }}
            />
          </div>
          <p className="text-[13px] leading-snug text-[var(--muted)]">{t('library.storageNote')}</p>
        </>
      )}
    </div>
  );
}

function PatternCard({
  pattern: p,
  fits,
  onPlay,
  playLabel,
  onShare,
  onDelete,
}: {
  pattern: Pattern;
  fits?: boolean;
  onPlay: () => void;
  playLabel?: string;
  onShare?: () => void;
  onDelete?: () => void;
}) {
  const { t } = useTranslation('panels');
  const cube = useCube();
  const patternText = usePatternText();
  const text = patternText(p);
  const count = moveCount(p);
  const loaded = !!cube.player.pattern && baseId(cube.player.pattern.id) === p.id;

  return (
    <li
      className={cx(
        'flex items-center gap-2 rounded-xl border bg-[var(--surface)] p-1.5 pl-2',
        loaded ? 'border-[var(--accent)]' : 'border-[var(--border)]',
      )}
    >
      <PatternThumb pattern={p} size={52} className="shrink-0 self-start" />
      <div className="min-w-0 flex-1 py-1">
        {fits && (
          <p className="mb-0.5 inline-flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--ok)_16%,transparent)] px-2 py-0.5 text-[12px] font-semibold text-[var(--text)]">
            <Icon name="check" className="h-3 w-3 text-[var(--ok)]" />
            {t('patterns.fits')}
          </p>
        )}
        <p className="text-[15px] leading-tight font-semibold text-[var(--text)]">{text.name}</p>
        {text.description && (
          <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-[var(--muted)]">{text.description}</p>
        )}
        <p className="mt-0.5 text-[12px] tabular-nums text-[var(--muted)]">
          {t('player.movesShort', { count })}, {t('library.stepsShort', { count: p.steps.length })}
        </p>
      </div>
      {onShare && (
        <button
          type="button"
          aria-label={t('library.share')}
          title={t('library.share')}
          onClick={onShare}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
        >
          <Icon name="share" />
        </button>
      )}
      {onDelete && (
        <button
          type="button"
          aria-label={t('library.delete')}
          title={t('library.delete')}
          onClick={onDelete}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--danger)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
        >
          <Icon name="trash" />
        </button>
      )}
      <Button
        variant={loaded ? 'secondary' : 'primary'}
        onClick={onPlay}
        className={cx('shrink-0', playLabel ? 'max-w-[132px] px-3 text-center leading-tight' : 'px-3.5')}
        aria-label={`${playLabel ?? t('library.play')}: ${text.name}`}
      >
        <Icon name="play" className="h-4 w-4" />
        {playLabel ?? t('library.play')}
      </Button>
    </li>
  );
}
