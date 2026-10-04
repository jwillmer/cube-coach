// Notation legend. Hover (mouse) or press and hold (touch) a move to light up its layer on the cube.
// Beginners only need the six side letters; the slice and whole-cube moves sit folded away below.
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useCube } from '../state/cube';
import { useKeymap, useSettings } from '../state/settings';
import { keyLabel, keysFor } from './keymap';
import { type NotationKey, notationText } from '@shared/content/content';
import { MOVE_FAMILIES, type MoveFamily } from './moves';
import { ChevronIcon, Hint, SectionTitle } from './ui';

const HOLD_MS = 180;

/** The six side letters, in the order a beginner reads them: top/bottom, left/right, front/back. */
const BASIC_ORDER = ['U', 'D', 'L', 'R', 'F', 'B'];
const BASIC = BASIC_ORDER.map((m) => MOVE_FAMILIES.find((f) => f.move === m)!).filter(Boolean);
const MORE = MOVE_FAMILIES.filter((f) => !BASIC_ORDER.includes(f.move));

function MoveChip({ move }: { move: string }) {
  const { setHighlightMove } = useCube();
  const timer = useRef<number | null>(null);
  const clear = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    setHighlightMove(null);
  };
  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    setHighlightMove(null);
  }, [setHighlightMove]);

  return (
    <button
      type="button"
      className="flex h-11 min-w-11 select-none items-center justify-center rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-2 font-display text-[17px] font-semibold [-webkit-touch-callout:none] hover:border-[var(--accent)] active:bg-[var(--accent-soft)]"
      onContextMenu={(e) => e.preventDefault()}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHighlightMove(move)}
      onPointerLeave={clear}
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse') return;
        timer.current = window.setTimeout(() => setHighlightMove(move), HOLD_MS);
      }}
      onPointerUp={(e) => e.pointerType !== 'mouse' && clear()}
      onPointerCancel={clear}
      onFocus={() => setHighlightMove(move)}
      onBlur={clear}
    >
      {move}
    </button>
  );
}

function Kbd({ children }: { children: string }) {
  return (
    <kbd className="inline-flex h-7 min-w-7 items-center justify-center rounded-md border border-b-2 border-[var(--border)] bg-[var(--surface)] px-1.5 font-sans text-[13px] font-semibold text-[var(--text)]">
      {children}
    </kbd>
  );
}

/** Front face with the right column lit and an arrow up: what R does, as a tiny picture. */
function MovePicture({ colour }: { colour: string }) {
  const cells = [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => ({ r, c })));
  return (
    <svg viewBox="0 0 64 64" className="hidden size-14 shrink-0 min-[360px]:block" aria-hidden="true">
      <rect x="4" y="4" width="48" height="56" rx="7" fill="var(--text)" opacity="0.88" />
      {cells.map(({ r, c }) => (
        <rect
          key={`${r}${c}`}
          x={8 + c * 14.5}
          y={8 + r * 17}
          width="12"
          height="14.5"
          rx="2.5"
          fill={c === 2 ? colour : 'var(--surface-2)'}
        />
      ))}
      <path d="M58 54V12" stroke="var(--accent)" strokeWidth="3.2" strokeLinecap="round" />
      <path d="m52.5 17.5 5.5-6 5.5 6" fill="none" stroke="var(--accent)" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function FamilyRow({ fam }: { fam: MoveFamily }) {
  const { t } = useTranslation('shell');
  const { colours } = useSettings().settings.scheme;
  // The active layout's key for this move (Learning: its letter); none → no key cap.
  const key = keysFor(useKeymap().bindings, fam.move).map(keyLabel).join(' ');
  return (
    <li className="flex items-center gap-3 rounded-2xl bg-[var(--surface-2)] p-2 pr-3">
      <div className="flex gap-1">
        {[fam.move, `${fam.move}'`, `${fam.move}2`].map((m) => (
          <MoveChip key={m} move={m} />
        ))}
      </div>
      <div className="min-w-0 flex-1 text-[14px] leading-snug">
        <span className="flex items-center gap-1.5">
          {fam.face && (
            <span aria-hidden="true" className="size-2.5 shrink-0 rounded-[3px] ring-1 ring-black/15" style={{ background: colours[fam.face] }} />
          )}
          {notationText(fam.move as NotationKey)}
        </span>
      </div>
      {key && (
        <span className="hidden shrink-0 [@media(pointer:fine)]:inline" aria-label={t('legend.keyFor', { key })}>
          <Kbd>{key}</Kbd>
        </span>
      )}
    </li>
  );
}

export default function Legend() {
  const { t } = useTranslation('shell');
  const { colours } = useSettings().settings.scheme;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <SectionTitle>{t('legend.title')}</SectionTitle>
        <Hint>{t('legend.intro')}</Hint>
      </div>

      {/* How to read a move: letter = side, ' = the other way, 2 = twice. */}
      <div className="flex items-center gap-3 rounded-2xl border border-[var(--border)] p-3">
        <MovePicture colour={colours.R} />
        <dl className="grid flex-1 grid-cols-[2.5rem_1fr] items-baseline gap-x-2 gap-y-1 text-[14px] leading-snug">
          <dt className="font-display text-[17px] font-semibold">R</dt>
          <dd>{t('legend.read.letter')}</dd>
          <dt className="font-display text-[17px] font-semibold">R'</dt>
          <dd>{t('legend.read.prime')}</dd>
          <dt className="font-display text-[17px] font-semibold">R2</dt>
          <dd>{t('legend.read.double')}</dd>
        </dl>
      </div>

      <ul className="grid gap-2">
        {BASIC.map((fam) => (
          <FamilyRow key={fam.move} fam={fam} />
        ))}
      </ul>

      <details className="group rounded-2xl border border-[var(--border)]">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 py-2 text-[15px] font-semibold [&::-webkit-details-marker]:hidden">
          <span className="flex-1">
            {t('legend.more')}
            <span className="block text-[13px] font-normal text-[var(--muted)]">{t('legend.moreHint')}</span>
          </span>
          <ChevronIcon className="size-5 shrink-0 text-[var(--muted)] transition group-open:rotate-180" />
        </summary>
        <ul className="grid gap-2 px-2 pb-2">
          {MORE.map((fam) => (
            <FamilyRow key={fam.move} fam={fam} />
          ))}
        </ul>
      </details>

      <div className="hidden flex-col gap-2 rounded-2xl border border-[var(--border)] p-3 [@media(pointer:fine)]:flex">
        <h3 className="font-display text-base font-semibold">{t('legend.keys')}</h3>
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 text-[14px]">
          <dt className="flex gap-1"><Kbd>Ctrl</Kbd><Kbd>Z</Kbd></dt>
          <dd>{t('legend.shortcuts.undo')}</dd>
          <dt className="flex gap-1"><Kbd>Ctrl</Kbd><Kbd>Shift</Kbd><Kbd>Z</Kbd></dt>
          <dd>{t('legend.shortcuts.redo')}</dd>
          <dt className="flex gap-1"><Kbd>Space</Kbd></dt>
          <dd>{t('legend.shortcuts.play')}</dd>
          <dt className="flex gap-1"><Kbd>←</Kbd><Kbd>→</Kbd></dt>
          <dd>{t('legend.shortcuts.move')}</dd>
          <dt className="flex gap-1"><Kbd>Alt</Kbd><Kbd>←</Kbd><Kbd>→</Kbd></dt>
          <dd>{t('legend.shortcuts.step')}</dd>
        </dl>
      </div>
    </div>
  );
}
