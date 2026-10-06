// Top bar: logo, the mode switch (Learn · Patterns · My cube), help and settings.
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Mode } from '../state/types';
import { MODES, useCube } from '../state/cube';
import { useSettings } from '../state/settings';
import Help from './Help';
import { ExitFocusIcon, GearIcon, HelpIcon, IconButton, LearnIcon, MyCubeIcon, PatternsIcon } from './ui';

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

const MODE_ICONS: Record<Mode, typeof LearnIcon> = { learn: LearnIcon, patterns: PatternsIcon, mycube: MyCubeIcon };

export function ModeSwitch() {
  const { t } = useTranslation('shell');
  const { mode, setMode } = useCube();
  return (
    <div role="tablist" aria-label={t('modes.label')} aria-keyshortcuts="Alt+M Alt+Shift+M" className="flex min-w-0 gap-0.5 rounded-2xl bg-[var(--surface-2)] p-1">
      {MODES.map((m) => {
        const active = m === mode;
        const Icon = MODE_ICONS[m];
        return (
          <button
            key={m}
            id={`mode-${m}`}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls="mode-panel"
            onClick={() => setMode(m)}
            className={`flex min-h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-2 text-[12px] leading-none font-semibold whitespace-nowrap transition sm:flex-row sm:gap-1.5 sm:px-3.5 sm:text-[15px] ${
              active
                ? 'bg-[var(--surface)] text-[var(--text)] shadow-[var(--shadow)]'
                : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            <Icon className={`size-[18px] shrink-0 ${active ? 'text-[var(--accent)]' : ''}`} />
            {t(`modes.${m}`)}
          </button>
        );
      })}
    </div>
  );
}

/** `onLegend` opens Settings → Legend (from the help's "Show all moves"). */
export default function Header({ onLegend, onSettings }: { onLegend: () => void; onSettings: () => void }) {
  const { t } = useTranslation('shell');
  const [help, setHelp] = useState(false);
  const closeHelp = useCallback(() => setHelp(false), []);
  // Another place opens (e.g. "?" → Settings → Keyboard): Help steps aside.
  useEffect(() => {
    window.addEventListener('cube:show-tab', closeHelp);
    return () => window.removeEventListener('cube:show-tab', closeHelp);
  }, [closeHelp]);
  return (
    <header className="flex h-[60px] shrink-0 items-center gap-1 px-2 sm:gap-2 sm:px-3">
      <div className="flex shrink-0 items-center gap-2 pl-1">
        <Logo />
        <h1 className="sr-only font-display text-[21px] font-semibold tracking-tight lg:not-sr-only">{t('appName')}</h1>
      </div>
      <div className="flex min-w-0 flex-1 justify-center">
        <ModeSwitch />
      </div>
      <div className="flex shrink-0 items-center">
        <IconButton label={t('header.help')} pressed={help} onClick={() => setHelp((h) => !h)}>
          <HelpIcon />
        </IconButton>
        <IconButton
          label={t('header.settings')}
          onClick={() => {
            setHelp(false);
            onSettings();
          }}
        >
          <GearIcon />
        </IconButton>
      </div>
      {help && <Help onClose={closeHelp} onLegend={onLegend} />}
    </header>
  );
}

/** The focus view's thin top bar: the logo and a way back out. */
export function FocusBar({ onExit }: { onExit: () => void }) {
  const { t } = useTranslation('shell');
  return (
    <header className="flex h-11 shrink-0 items-center gap-2 px-2 sm:px-3">
      <div className="flex min-w-0 flex-1 items-center gap-2 pl-1">
        <span className="scale-75">
          <Logo />
        </span>
        <h1 className="truncate font-display text-[15px] font-semibold tracking-tight text-[var(--muted)]">{t('appName')}</h1>
      </div>
      <button
        type="button"
        onClick={onExit}
        aria-keyshortcuts="Alt+F Escape"
        className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[14px] font-semibold text-[var(--accent)] hover:bg-[var(--surface-2)]"
      >
        <ExitFocusIcon className="size-[18px]" />
        {t('focus.exit')}
      </button>
    </header>
  );
}
