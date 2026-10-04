// Under the cube: undo / redo, then a compact, horizontally scrolling row of move buttons.
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useCube } from '../state/cube';
import { useSettings } from '../state/settings';
import { MOVE_FAMILIES } from './moves';
import { IconButton, RedoIcon, UndoIcon } from './ui';

const SUFFIXES = ['', "'", '2'] as const;

export default function MoveButtons() {
  const { t } = useTranslation('shell');
  const cube = useCube();
  const { colours } = useSettings().settings.scheme;
  const { setHighlightMove } = cube;
  // A hovered button can unmount under the mouse (bar hidden): don't leave its layer lit.
  useEffect(() => () => setHighlightMove(null), [setHighlightMove]);

  return (
    <div className="flex shrink-0 items-center gap-1 pb-2 pl-2">
      <div className="flex shrink-0 rounded-xl bg-[var(--surface)] p-0.5 shadow-[var(--shadow)]">
        <IconButton label={t('header.undo')} disabled={!cube.canUndo} onClick={() => void cube.undo()}>
          <UndoIcon className="size-5" />
        </IconButton>
        <IconButton label={t('header.redo')} disabled={!cube.canRedo} onClick={() => void cube.redo()}>
          <RedoIcon className="size-5" />
        </IconButton>
      </div>
    <nav aria-label={t('moveBar.label')} className="scroll-x min-w-0 flex-1 pr-3 pl-1">
      <div className="flex w-max gap-2 py-0.5">
        {MOVE_FAMILIES.map((fam) => (
          <div key={fam.move} className="flex rounded-xl bg-[var(--surface)] p-0.5 shadow-[var(--shadow)]">
            {SUFFIXES.map((s) => {
              const move = fam.move + s;
              return (
                <button
                  key={move}
                  type="button"
                  aria-label={t('moveBar.turn', { move })}
                  onClick={() => void cube.turn(move).catch(() => undefined)}
                  onPointerEnter={(e) => e.pointerType === 'mouse' && cube.setHighlightMove(move)}
                  onPointerLeave={(e) => e.pointerType === 'mouse' && cube.setHighlightMove(null)}
                  className="relative flex h-11 min-w-11 items-center justify-center rounded-[10px] px-2 font-display text-[17px] font-semibold text-[var(--text)] transition hover:bg-[var(--surface-2)] active:scale-95"
                >
                  {fam.face && s === '' && (
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 left-1.5 size-2 rounded-[3px] ring-1 ring-black/15"
                      style={{ background: colours[fam.face] }}
                    />
                  )}
                  {move}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </nav>
    </div>
  );
}
