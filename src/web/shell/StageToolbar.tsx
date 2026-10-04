// Small overlays in the top corners of the cube stage: view lock and (where it helps) the
// skeleton toggle on the left, the three preset views on the right.
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { ViewPreset } from '../cube3d/types';
import { useCube } from '../state/cube';
import { LockIcon, PresetIcon, SkeletonIcon, UnlockIcon } from './ui';

const PRESETS: readonly ViewPreset[] = ['front-right', 'front-left', 'below'];

/** Two small pills in the top corners: stacked on phones (beside the cube), in a row on wider screens. */
const PILL =
  'absolute top-2 z-10 flex flex-col gap-0.5 rounded-[18px] border border-[var(--border)] bg-[color-mix(in_srgb,var(--surface)_82%,transparent)] p-0.5 shadow-[var(--shadow)] backdrop-blur-sm sm:flex-row';

function ToolButton({
  label,
  pressed,
  onClick,
  children,
}: {
  label: string;
  pressed?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={`inline-flex size-11 items-center justify-center rounded-[14px] transition active:scale-95 ${
        pressed ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--muted)] hover:text-[var(--text)]'
      }`}
    >
      {children}
    </button>
  );
}

export default function StageToolbar() {
  const { t } = useTranslation('shell');
  const cube = useCube();
  const showSkeleton = cube.mode === 'mycube' || (!!cube.player.pattern && cube.playerTarget === cube.target);
  return (
    <>
      <div role="toolbar" aria-label={t('view.label')} className={`${PILL} left-2`}>
        <ToolButton
          label={cube.viewLocked ? t('view.unlock') : t('view.lock')}
          pressed={cube.viewLocked}
          onClick={() => cube.setViewLocked(!cube.viewLocked)}
        >
          {cube.viewLocked ? <LockIcon className="size-5" /> : <UnlockIcon className="size-5" />}
        </ToolButton>
        {showSkeleton && (
          <ToolButton
            label={cube.skeleton ? t('view.skeletonOn') : t('view.skeletonOff')}
            pressed={cube.skeleton}
            onClick={() => cube.setSkeleton(!cube.skeleton)}
          >
            <SkeletonIcon className="size-5" />
          </ToolButton>
        )}
      </div>
      <div role="toolbar" aria-label={t('view.presetsLabel')} className={`${PILL} right-2`}>
        {PRESETS.map((p) => (
          <ToolButton key={p} label={t(`view.presets.${p}`)} pressed={cube.viewPreset === p} onClick={() => cube.setViewPreset(p)}>
            <PresetIcon preset={p} className="size-[22px]" />
          </ToolButton>
        ))}
      </div>
    </>
  );
}
