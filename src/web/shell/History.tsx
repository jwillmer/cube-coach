// The moves made on the cube on screen since it was last replaced (reset, scramble, copy,
// new practice cube): done moves as chips, undone ones greyed after the cursor. Tapping a chip
// undoes or redoes up to it. Collapsible; folded by default on phones.
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCube } from '../state/cube';
import { ChevronIcon } from './ui';

const chip =
  'flex h-11 min-w-11 items-center justify-center rounded-[10px] border px-2 font-display text-[16px] font-semibold transition focus-visible:outline-2 focus-visible:outline-[var(--accent)]';

function startsOpen(): boolean {
  try {
    return window.matchMedia('(min-width: 900px), (orientation: landscape) and (min-width: 560px)').matches;
  } catch {
    return false;
  }
}

export default function History({ className = '' }: { className?: string }) {
  const { t } = useTranslation('score');
  const { history, goToHistory, setHighlightMove } = useCube();
  const [open, setOpen] = useState(startsOpen);
  const listRef = useRef<HTMLOListElement>(null);
  useEffect(() => () => setHighlightMove(null), [setHighlightMove]);

  // Keep the cursor in view when the list is long (it scrolls inside its own box).
  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    const el = list?.querySelector<HTMLElement>('[data-cursor]');
    if (!list || !el) return;
    // Only the list scrolls (never the sheet around it).
    if (el.offsetTop < list.scrollTop) list.scrollTop = el.offsetTop - 4;
    else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight)
      list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight + 4;
  }, [open, history.index]);

  const { moves, index } = history;
  if (!moves.length) return null;

  return (
    <section className={`rounded-2xl border border-[var(--border)] ${className}`}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="move-history"
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-12 w-full items-center gap-3 rounded-2xl px-4 text-left"
      >
        <span className="flex-1 text-[16px] font-semibold">
          {t('history.title')} <span className="font-normal text-[var(--muted)]">· {t('history.count', { count: index })}</span>
        </span>
        <ChevronIcon className={`size-5 shrink-0 text-[var(--muted)] transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div id="move-history" className="flex flex-col gap-2 border-t border-[var(--border)] px-3 pt-3 pb-3">
          <ol ref={listRef} aria-label={t('history.label')} className="relative flex max-h-[168px] flex-wrap items-center gap-1.5 overflow-y-auto">
            <li>
              <button
                type="button"
                aria-label={t('history.startLabel')}
                aria-current={index === 0 ? 'step' : undefined}
                onClick={() => void goToHistory(0)}
                className={`${chip} text-[13px] ${
                  index === 0
                    ? 'border-[var(--accent)] text-[var(--accent)]'
                    : 'border-transparent text-[var(--muted)] hover:border-[var(--border)]'
                }`}
              >
                {t('history.start')}
              </button>
            </li>
            {index === 0 && <Cursor />}
            {moves.map((m, i) => {
              const done = i < index;
              const current = i === index - 1;
              return [
                <li key={i}>
                  <button
                    type="button"
                    aria-label={t(done ? 'history.chip' : 'history.chipUndone', { n: i + 1, move: m })}
                    aria-current={current ? 'step' : undefined}
                    onClick={() => void goToHistory(i + 1)}
                    onPointerEnter={(e) => e.pointerType === 'mouse' && setHighlightMove(m)}
                    onPointerLeave={() => setHighlightMove(null)}
                    className={`${chip} ${
                      current
                        ? 'border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_14%,var(--surface))] text-[var(--text)]'
                        : done
                          ? 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)]'
                          : 'border-dashed border-[var(--border)] bg-transparent text-[var(--muted)] opacity-60'
                    }`}
                  >
                    {m}
                  </button>
                </li>,
                current ? <Cursor key={`c${i}`} /> : null,
              ];
            })}
          </ol>
          <p className="text-[13px] leading-snug text-[var(--muted)]">{t('history.hint')}</p>
        </div>
      )}
    </section>
  );
}

function Cursor() {
  return <li data-cursor aria-hidden className="h-8 w-[3px] rounded-full bg-[var(--accent)]" />;
}
