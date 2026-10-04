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
import { baseId, useMyCube } from './myCube';
import { Button, Icon, Notice, cx, learnLoaded, showTab, usePatternText, useScrollTopOn, useStageText } from './shared';

type Tab = 'builtin' | 'ai' | 'mine';
type View = 'list' | 'player' | 'mismatch';

function moveCount(p: Pattern): number {
  try {
    return patternMoves(p).length;
  } catch {
    return 0;
  }
}

/** Where the panel was left (kept while the page is open, so switching modes comes back here). */
const memory: { lastId?: string; view?: View; tab?: Tab; sel?: Pattern | null; mismatch?: PatternFit | null; preTurn?: string } = {};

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

  const [view, setView] = useState<View>(
    memory.view === 'player' && player.pattern && fromLearn(player.pattern.id)
      ? 'list'
      : memory.view ?? (player.pattern && !fromLearn(player.pattern.id) ? 'player' : 'list'),
  );
  const [sel, setSel] = useState<Pattern | null>(
    memory.sel !== undefined ? memory.sel : player.pattern ? findBase(player.pattern.id) ?? player.pattern : null,
  );
  const [mismatch, setMismatch] = useState<PatternFit | null>(memory.mismatch ?? null);
  const [preTurn, setPreTurn] = useState(memory.preTurn ?? '');
  const [error, setError] = useState<string | null>(null);
  Object.assign(memory, { view, sel, mismatch, preTurn });

  // A pattern loaded from elsewhere (your AI, a share link, "Play it" after recording) opens
  // the player, on the cube it was loaded on.
  useEffect(() => {
    if (loadedId === memory.lastId) return;
    memory.lastId = loadedId;
    if (!loadedId || !player.pattern || fromLearn(loadedId)) return;
    if (!loadedId.startsWith('next/')) setSel(findBase(loadedId) ?? player.pattern);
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
      my.loadOnMine(p, f.preTurn ?? '');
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
    setView('list');
    setError(null);
  };

  // Phone Back: from the player or the "doesn't fit" card back to the list.
  useBackLayer(view !== 'list', toList);
  const topRef = useScrollTopOn(view);

  if (view === 'player' && player.pattern) {
    const onMine = cube.playerTarget === 'mine';
    const isNext = player.pattern.id.startsWith('next/');
    const notice: ReactNode =
      onMine && (preTurn || isNext) ? (
        <Notice tone="muted">{isNext ? t('fit.nextNotice') : t('fit.preTurnNotice', { move: preTurn })}</Notice>
      ) : null;
    return (
      <div ref={topRef} className="flex min-h-full scroll-mt-0 flex-col">
        <div className="flex items-center justify-between gap-2 px-4 pt-3">
          <BackToList onClick={toList} />
          <TargetSwitch value={target} onChange={switchTarget} small />
        </div>
        <PlayerPanel notice={notice} />
      </div>
    );
  }

  if (view === 'mismatch' && mismatch && sel) {
    return (
      <div ref={topRef} className="flex flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <BackToList onClick={toList} />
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

  return (
    <div ref={topRef}>
    <Library
      target={target}
      onTarget={switchTarget}
      onOpen={open}
      onNextStep={nextStep}
      error={error}
      fit={my.fit}
    />
    </div>
  );
}

function BackToList({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation('panels');
  return (
    <button
      type="button"
      onClick={onClick}
      className="-ml-2 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-[15px] font-semibold text-[var(--accent)] hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
    >
      <Icon name="prev" className="h-4 w-4" />
      {t('patterns.allPatterns')}
    </button>
  );
}

/** Example | My cube — which cube the patterns play on. */
function TargetSwitch({ value, onChange, small }: { value: CubeTarget; onChange: (t: CubeTarget) => void; small?: boolean }) {
  const { t } = useTranslation('panels');
  return (
    <div
      role="radiogroup"
      aria-label={t('patterns.target.label')}
      className={cx('grid grid-cols-2 gap-1 rounded-xl bg-[var(--surface-2)] p-1', small && 'w-[210px] max-w-full')}
    >
      {(['example', 'mine'] as const).map((x) => (
        <button
          key={x}
          type="button"
          role="radio"
          aria-checked={value === x}
          onClick={() => onChange(x)}
          className={cx(
            'rounded-lg px-2 font-semibold transition-colors',
            small ? 'min-h-10 text-[14px]' : 'min-h-11 text-[15px]',
            'focus-visible:outline-2 focus-visible:outline-[var(--accent)]',
            value === x
              ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
              : 'text-[var(--muted)] hover:text-[var(--text)]',
          )}
        >
          {t(`patterns.target.${x}`)}
        </button>
      ))}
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
  onNextStep,
  error,
  fit,
}: {
  target: CubeTarget;
  onTarget: (t: CubeTarget) => void;
  onOpen: (p: Pattern) => void;
  onNextStep: () => void;
  error: string | null;
  fit: (p: Pattern) => PatternFit;
}) {
  const { t } = useTranslation('panels');
  const patterns = usePatterns();
  const stageText = useStageText();
  const [tab, setTab] = useState<Tab>(memory.tab ?? 'builtin');
  memory.tab = tab;
  const [notice, setNotice] = useState<{ tone: 'ok' | 'danger'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const onMine = target === 'mine';

  // On "My cube": which patterns fit the user's cube right now.
  const fits = useMemo(() => {
    const m = new Set<string>();
    if (!onMine) return m;
    for (const p of [...BUILTIN_PATTERNS, ...patterns.ai, ...patterns.mine]) if (fit(p).ok) m.add(p.id);
    return m;
  }, [onMine, fit, patterns.ai, patterns.mine]);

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
        <TargetSwitch value={target} onChange={onTarget} small />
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
  onShare,
  onDelete,
}: {
  pattern: Pattern;
  fits?: boolean;
  onPlay: () => void;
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
        'flex items-center gap-2 rounded-xl border bg-[var(--surface)] p-1.5 pl-3',
        loaded ? 'border-[var(--accent)]' : 'border-[var(--border)]',
      )}
    >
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
      <Button variant={loaded ? 'secondary' : 'primary'} onClick={onPlay} className="shrink-0 px-3.5" aria-label={`${t('library.play')}: ${text.name}`}>
        <Icon name="play" className="h-4 w-4" />
        {t('library.play')}
      </Button>
    </li>
  );
}
