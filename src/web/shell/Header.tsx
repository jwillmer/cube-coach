// Top bar: name, and the view controls that apply everywhere.
import { useTranslation } from 'react-i18next';
import { useCube } from '../state/cube';
import { useSettings } from '../state/settings';
import { HelpIcon, IconButton, RedoIcon, ResetViewIcon, SkeletonIcon, UndoIcon } from './ui';

/** A tiny cube face in the user's own colours: the brand follows the cube in your hand. */
export function Logo() {
  const { colours, body } = useSettings().settings.scheme;
  const cells = [colours.U, colours.R, colours.F, colours.D];
  return (
    <span
      aria-hidden="true"
      className="grid size-8 shrink-0 rotate-[-8deg] grid-cols-2 gap-[2px] rounded-[9px] p-[3px] shadow-[var(--shadow)]"
      style={{ background: body }}
    >
      {cells.map((c, i) => (
        <span key={i} className="rounded-[4px]" style={{ background: c }} />
      ))}
    </span>
  );
}

export default function Header({ onLegend }: { onLegend: () => void }) {
  const { t } = useTranslation('shell');
  const cube = useCube();
  return (
    <header className="flex h-14 shrink-0 items-center gap-0.5 px-2 sm:gap-1 sm:px-3">
      <div className="mr-auto flex min-w-0 items-center gap-2 pl-1">
        <Logo />
        <h1 className="truncate font-display text-[19px] sm:text-[21px] font-semibold tracking-tight">{t('appName')}</h1>
      </div>
      <IconButton label={t('header.legend')} onClick={onLegend}>
        <HelpIcon />
      </IconButton>
      <IconButton
        label={cube.skeleton ? t('header.skeletonOn') : t('header.skeletonOff')}
        pressed={cube.skeleton}
        onClick={() => cube.setSkeleton(!cube.skeleton)}
      >
        <SkeletonIcon />
      </IconButton>
      <IconButton label={t('header.undo')} disabled={!cube.canUndo} onClick={() => void cube.undo()}>
        <UndoIcon />
      </IconButton>
      <IconButton label={t('header.redo')} disabled={!cube.canRedo} onClick={() => void cube.redo()}>
        <RedoIcon />
      </IconButton>
      <IconButton label={t('header.resetView')} onClick={cube.resetView}>
        <ResetViewIcon />
      </IconButton>
    </header>
  );
}
