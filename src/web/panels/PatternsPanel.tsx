// The pattern library: built-in patterns grouped by stage, patterns your AI made, your own.
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BUILTIN_PATTERNS, type Pattern, STAGES, patternMoves } from '@shared/patterns';
import { patternShareUrl, useCube } from '../state/cube';
import { usePatterns } from '../state/patterns';
import { Button, Icon, Notice, cx, showTab, usePatternText, useStageText } from './shared';

type Tab = 'builtin' | 'ai' | 'mine';

function moveCount(p: Pattern): number {
  try {
    return patternMoves(p).length;
  } catch {
    return 0;
  }
}

export default function PatternsPanel() {
  const { t } = useTranslation('panels');
  const patterns = usePatterns();
  const stageText = useStageText();
  const [tab, setTab] = useState<Tab>('builtin');
  const [notice, setNotice] = useState<{ tone: 'ok' | 'danger'; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const groups = useMemo(
    () =>
      STAGES.map((stage) => ({
        stage,
        items: BUILTIN_PATTERNS.filter((p) => p.stage === stage),
      })).filter((g) => g.items.length > 0),
    [],
  );

  const list = tab === 'ai' ? patterns.ai : tab === 'mine' ? patterns.mine : [];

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
      <div role="tablist" aria-label={t('library.title')} className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--surface-2)] p-1">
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
              'min-h-11 rounded-lg px-2 text-[15px] font-semibold transition-colors',
              'focus-visible:outline-2 focus-visible:outline-[var(--accent)]',
              tab === x.id
                ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm'
                : 'text-[var(--muted)] hover:text-[var(--text)]',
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
                  <PatternCard key={p.id} pattern={p} />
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
              {tab === 'mine' && (
                <Button variant="primary" className="mt-3" onClick={() => showTab('mine')}>
                  {t('library.recordOwn')}
                </Button>
              )}
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {list.map((p) => (
                <PatternCard
                  key={p.id}
                  pattern={p}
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
  onShare,
  onDelete,
}: {
  pattern: Pattern;
  onShare?: () => void;
  onDelete?: () => void;
}) {
  const { t } = useTranslation('panels');
  const cube = useCube();
  const patternText = usePatternText();
  const text = patternText(p);
  const count = moveCount(p);
  const loaded = cube.player.pattern?.id === p.id;

  const play = () => {
    cube.loadPattern(p);
    showTab('player');
  };

  return (
    <li
      className={cx(
        'flex items-center gap-2 rounded-xl border bg-[var(--surface)] p-1.5 pl-3',
        loaded ? 'border-[var(--accent)]' : 'border-[var(--border)]',
      )}
    >
      <div className="min-w-0 flex-1 py-1">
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
      <Button variant={loaded ? 'secondary' : 'primary'} onClick={play} className="shrink-0 px-3.5" aria-label={`${t('library.play')}: ${text.name}`}>
        <Icon name="play" className="h-4 w-4" />
        {t('library.play')}
      </Button>
    </li>
  );
}
