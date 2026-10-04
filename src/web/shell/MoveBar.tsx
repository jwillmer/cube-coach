// Compact, horizontally scrolling row of move buttons under the cube.
import { useTranslation } from 'react-i18next';
import { useCube } from '../state/cube';
import { useSettings } from '../state/settings';
import { MOVE_FAMILIES } from './moves';

const SUFFIXES = ['', "'", '2'] as const;

export default function MoveBar() {
  const { t } = useTranslation('shell');
  const cube = useCube();
  const { colours } = useSettings().settings.scheme;

  return (
    <nav aria-label={t('moveBar.label')} className="scroll-x shrink-0 px-3 pb-2">
      <div className="flex w-max gap-2">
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
  );
}
