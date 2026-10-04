// Notation legend. Hover (mouse) or press and hold (touch) a move to light up its layer on the cube.
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useCube } from '../state/cube';
import { useSettings } from '../state/settings';
import { type NotationKey, notationText } from '@shared/content/content';
import { MOVE_FAMILIES } from './moves';
import { Hint, SectionTitle } from './ui';

const HOLD_MS = 180;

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

export default function Legend() {
  const { t } = useTranslation('shell');
  const { colours } = useSettings().settings.scheme;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <SectionTitle>{t('legend.title')}</SectionTitle>
        <Hint>{t('legend.intro')}</Hint>
      </div>

      <ul className="grid gap-2">
        {MOVE_FAMILIES.map((fam) => (
          <li key={fam.move} className="flex items-center gap-3 rounded-2xl bg-[var(--surface-2)] p-2 pr-3">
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
            <span className="hidden shrink-0 [@media(pointer:fine)]:inline" aria-label={t('legend.keyFor', { key: fam.key })}>
              <Kbd>{fam.key}</Kbd>
            </span>
          </li>
        ))}
      </ul>

      <div className="flex flex-col gap-2 rounded-2xl border border-[var(--border)] p-3">
        <h3 className="font-display text-base font-semibold">{t('legend.modifiers')}</h3>
        <dl className="grid grid-cols-[2.75rem_1fr] gap-x-2 gap-y-2 text-[14px] leading-relaxed">
          {(['plain', 'prime', 'double'] as const).map((k, i) => (
            <div key={k} className="contents">
              <dt className="font-display text-[17px] font-semibold">{['R', "R'", 'R2'][i]}</dt>
              <dd>{k === 'plain' ? t('legend.plain') : notationText(k)}</dd>
            </div>
          ))}
        </dl>
      </div>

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
