// Settings (gear): colours, legend, own recordings and the AI connection. A bottom sheet on
// phones, a side panel on wide screens; the cube stays in view above / beside it.
import { useEffect, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import MinePanel from '../panels/MinePanel';
import ConnectAI from '../relay/ConnectAI';
import ColoursPanel from './ColoursPanel';
import ErrorBoundary from './ErrorBoundary';
import InstallHint from './InstallHint';
import LanguageSwitcher from './LanguageSwitcher';
import Legend from './Legend';
import ScoreSettings from './ScoreSettings';
import { SpeedSetting } from './SetupPanel';
import ShortcutsPanel from './ShortcutsPanel';
import { CloseIcon, IconButton } from './ui';

export type SettingsSection = 'colours' | 'legend' | 'keys' | 'mine' | 'connect';
export const SETTINGS_SECTIONS: readonly SettingsSection[] = ['colours', 'legend', 'keys', 'mine', 'connect'];

export default function SettingsSheet({
  section,
  onSection,
  onClose,
  wide,
}: {
  section: SettingsSection;
  onSection: (s: SettingsSection) => void;
  onClose: () => void;
  wide: boolean;
}) {
  const { t } = useTranslation('shell');
  const closeRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  // Focus moves into the dialog and goes back where it came from on close.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      before?.focus?.();
    };
  }, [onClose]);

  useLayoutEffect(() => {
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }, [section]);

  return (
    // Never over the cube, and the cube stays usable: the legend lights up layers on it, colour
    // changes show live and a recording follows turns made on the cube itself.
    <div className={`pointer-events-none fixed inset-0 z-40 flex ${wide ? 'justify-end' : 'flex-col justify-end'}`}>
      <div
        role="dialog"
        aria-modal="false"
        aria-labelledby="settings-title"
        className={`pointer-events-auto flex flex-col bg-[var(--surface)] text-[var(--text)] shadow-[var(--shadow)] ${
          wide
            ? 'h-dvh w-[min(480px,60vw)] border-l border-[var(--border)] pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)]'
            : // The legend is lower, so the layer a held move lights up stays in view above it.
              `${section === 'legend' ? 'h-[46dvh]' : 'h-[56dvh]'} w-full rounded-t-[24px] border-t border-[var(--border)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]`
        }`}
      >
        <div className="flex shrink-0 items-center gap-2 px-3 pt-2 sm:px-4 sm:pt-3">
          <h2 id="settings-title" className="mr-auto pl-1 font-display text-[22px] font-semibold tracking-tight">
            {t('settings.title')}
          </h2>
          <IconButton ref={closeRef} label={t('settings.close')} onClick={onClose}>
            <CloseIcon />
          </IconButton>
        </div>
        <div role="tablist" aria-label={t('settings.sections')} className="scroll-x flex shrink-0 gap-1.5 px-3 pt-2 pb-3 sm:px-4">
          {SETTINGS_SECTIONS.map((s) => (
            <button
              key={s}
              id={`settings-tab-${s}`}
              type="button"
              role="tab"
              aria-selected={section === s}
              aria-controls="settings-panel"
              onClick={() => onSection(s)}
              className={`min-h-11 shrink-0 rounded-full px-4 text-[15px] font-semibold transition ${
                section === s
                  ? 'bg-[var(--text)] text-[var(--bg)]'
                  : 'bg-[var(--surface-2)] text-[var(--muted)] hover:text-[var(--text)]'
              }`}
            >
              {s === 'keys' ? t('keys:tab') : t(`settings.${s}`)}
            </button>
          ))}
        </div>
        <div
          ref={bodyRef}
          id="settings-panel"
          role="tabpanel"
          aria-labelledby={`settings-tab-${section}`}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-[var(--border)] px-4 pt-4 pb-[max(24px,env(safe-area-inset-bottom))] sm:px-5"
        >
          <ErrorBoundary key={section}>
            {section === 'colours' && (
              <div className="flex flex-col gap-6">
                <LanguageSwitcher />
                <hr className="border-[var(--border)]" />
                <ColoursPanel />
                <hr className="border-[var(--border)]" />
                <SpeedSetting />
                <ScoreSettings />
                <InstallHint />
                <p className="text-[13px] text-[var(--muted)]">{t('settings.version', { version: __APP_VERSION__ })}</p>
              </div>
            )}
            {section === 'legend' && <Legend />}
            {section === 'keys' && <ShortcutsPanel />}
            {section === 'mine' && <MinePanel />}
            {section === 'connect' && <ConnectAI />}
          </ErrorBoundary>
        </div>
      </div>
    </div>
  );
}
