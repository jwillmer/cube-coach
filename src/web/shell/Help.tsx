// Help ("?"): a short page about how to use Cube Coach — the three modes, how to hold the cube,
// how to read moves, turning and the view controls, where to get help for a specific problem and
// the optional AI link. A compact bottom sheet on phones (the cube stays in view above it), a
// side panel on wide screens.
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { openHelp } from '../panels/help/nav';
import { showTab } from '../panels/shared';
import { useSettings } from '../state/settings';
import { useBackLayer } from './backNav';
import { openShortcuts, useMediaQuery } from './hooks';
import LanguageSwitcher from './LanguageSwitcher';
import { Button, CloseIcon, FocusIcon, IconButton, LearnIcon, LockIcon, MyCubeIcon, PatternsIcon, PresetIcon, SkeletonIcon } from './ui';

const WIDE_QUERY = '(min-width: 900px), (orientation: landscape) and (min-width: 560px)';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="font-display text-[17px] font-semibold tracking-tight">{title}</h3>
      {children}
    </section>
  );
}

function Row({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-start gap-2.5 text-[14px] leading-snug">
      <span className="mt-px flex size-5 shrink-0 items-center justify-center text-[var(--accent)]">{icon}</span>
      <span className="min-w-0 flex-1">{children}</span>
    </li>
  );
}

const P = ({ children }: { children: ReactNode }) => <p className="text-[14px] leading-snug text-[var(--text)]">{children}</p>;

export default function Help({ onClose, onLegend }: { onClose: () => void; onLegend: () => void }) {
  const { t } = useTranslation('shell');
  const { t: tk } = useTranslation('keys');
  const { resolveText } = useSettings();
  const wide = useMediaQuery(WIDE_QUERY);
  const closeRef = useRef<HTMLButtonElement>(null);
  useBackLayer(true, onClose);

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

  const go = (fn: () => void) => () => {
    onClose();
    fn();
  };

  return createPortal(
    <div className={`pointer-events-none fixed inset-0 z-50 flex ${wide ? 'justify-end' : 'flex-col justify-end'}`}>
      <div
        role="dialog"
        aria-modal="false"
        aria-labelledby="help-title"
        className={`pointer-events-auto flex flex-col bg-[var(--surface)] text-[var(--text)] shadow-[var(--shadow)] ${
          wide
            ? 'h-dvh w-[min(420px,55vw)] border-l border-[var(--border)] pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)]'
            : 'h-[46dvh] w-full rounded-t-[24px] border-t border-[var(--border)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]'
        }`}
      >
        <div className="flex shrink-0 items-center gap-2 border-b border-[var(--border)] px-3 py-1.5 sm:px-4 sm:py-2">
          <h2 id="help-title" className="mr-auto pl-1 font-display text-[20px] font-semibold tracking-tight">
            {t('help.title')}
          </h2>
          <IconButton ref={closeRef} label={t('help.close')} onClick={onClose}>
            <CloseIcon />
          </IconButton>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-4 pt-3 pb-[max(24px,env(safe-area-inset-bottom))] sm:px-5">
          <Section title={t('help.modes.title')}>
            <ul className="flex flex-col gap-1.5">
              <Row icon={<LearnIcon className="size-[18px]" />}>
                <b>{t('modes.learn')}</b> · {t('help.modes.learn')}
              </Row>
              <Row icon={<PatternsIcon className="size-[18px]" />}>
                <b>{t('modes.patterns')}</b> · {t('help.modes.patterns')}
              </Row>
              <Row icon={<MyCubeIcon className="size-[18px]" />}>
                <b>{t('modes.mycube')}</b> · {t('help.modes.mycube')}
              </Row>
            </ul>
          </Section>

          <Section title={t('help.hold.title')}>
            <P>{resolveText(t('help.hold.body'))}</P>
          </Section>

          <Section title={t('help.moves.title')}>
            <P>{t('help.moves.body')}</P>
            <Button className="self-start" onClick={go(onLegend)}>
              {t('help.moves.showAll')}
            </Button>
          </Section>

          <Section title={t('help.turning.title')}>
            <ul className="flex flex-col gap-1.5">
              <Row icon={<span className="size-2 rounded-full bg-current" />}>{t('help.turning.drag')}</Row>
              <Row icon={<span className="size-2 rounded-full bg-current" />}>{t('help.turning.look')}</Row>
              <Row icon={<LockIcon className="size-[18px]" />}>{t('help.turning.lock')}</Row>
              <Row icon={<SkeletonIcon className="size-[18px]" />}>{t('help.turning.skeleton')}</Row>
              <Row icon={<PresetIcon preset="front-right" className="size-[18px]" />}>{t('help.turning.presets')}</Row>
              <Row icon={<FocusIcon className="size-[18px]" />}>{t('help.turning.focus')}</Row>
            </ul>
          </Section>

          <Section title={tk('title')}>
            <P>{tk('helpBody')}</P>
            <Button className="self-start" aria-keyshortcuts="?" onClick={go(openShortcuts)}>
              {tk('open')}
            </Button>
          </Section>

          <Section title={t('help.stuck.title')}>
            <P>{t('help.stuck.body')}</P>
            <Button className="self-start" onClick={go(openHelp)}>
              {t('help.stuck.button')}
            </Button>
          </Section>

          <Section title={t('help.ai.title')}>
            <P>{t('help.ai.body')}</P>
            <Button className="self-start" onClick={go(() => showTab('connect'))}>
              {t('help.ai.button')}
            </Button>
          </Section>

          <LanguageSwitcher compact />
        </div>
      </div>
    </div>,
    document.body,
  );
}
