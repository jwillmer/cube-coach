// Small overlays in the top corners of the cube stage: view lock and (where it helps) the
// skeleton toggle on the left, the three preset views on the right. Each button names what it
// does: a tooltip on hover (mouse), and on touch screens a one-time hint the first time the
// toolbar shows.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import type { ViewPreset } from '../cube3d/types';
import { useCube } from '../state/cube';
import { loadStored, saveStored } from '../storage';
import { webglAvailable } from '../cube3d/NoWebGL';
import { useFocusView } from './focusView';
import { isStandalone } from './InstallHint';
import { VIEW_KEYS, type ViewAction } from './keymap';
import { CloseIcon, ExitFocusIcon, FocusIcon, LockIcon, PresetIcon, SkeletonIcon, UnlockIcon } from './ui';

const PRESETS: readonly ViewPreset[] = ['front-right', 'front-left', 'below'];
const HINT_KEY = 'hint.stageToolbar.v1';
const INSTALL_TIP_KEY = 'hint.installTip.v1';
/** The install tip waits for a roomy stage (sheet pulled down, focus view), so it never hides the cube. */
const INSTALL_TIP_MIN_STAGE = 380;

/** Two small pills in the top corners: stacked on phones (beside the cube), in a row on wider screens. */
const PILL =
  'absolute top-2 z-10 flex flex-col gap-0.5 rounded-[18px] border border-[var(--border)] bg-[color-mix(in_srgb,var(--surface)_82%,transparent)] p-0.5 shadow-[var(--shadow)] backdrop-blur-sm sm:flex-row';

/** Tooltip on hover-capable devices only; touch screens get the one-time hint instead. */
const TIP =
  'pointer-events-none absolute top-full z-20 mt-1.5 hidden w-max max-w-[220px] rounded-lg bg-[var(--text)] px-2.5 py-1.5 text-left text-[13px] leading-snug font-medium text-[var(--bg)] opacity-0 shadow-[var(--shadow)] transition-opacity delay-150 [@media(hover:hover)]:block group-hover:opacity-100 group-focus-visible:opacity-100';

function ToolButton({
  label,
  tip,
  side,
  pressed,
  keys,
  onClick,
  children,
}: {
  label: string;
  tip: string;
  side: 'left' | 'right';
  pressed?: boolean;
  /** Keyboard shortcut(s), shown in the tooltip and announced as aria-keyshortcuts. */
  keys?: readonly ViewAction[];
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      aria-keyshortcuts={keys?.map((k) => VIEW_KEYS[k].join('+')).join(' ')}
      onClick={onClick}
      className={`group relative inline-flex size-11 items-center justify-center rounded-[14px] transition active:scale-95 ${
        pressed ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--muted)] hover:text-[var(--text)]'
      }`}
    >
      {children}
      <span aria-hidden="true" className={`${TIP} ${side === 'left' ? 'left-0' : 'right-0'}`}>
        {tip}
        {keys && (
          <span className="mt-1 flex flex-wrap gap-1">
            {keys.map((k) => (
              <kbd key={k} className="rounded border border-current/30 px-1 font-sans text-[11px] font-semibold opacity-80">
                {VIEW_KEYS[k].join('+')}
              </kbd>
            ))}
          </span>
        )}
      </span>
    </button>
  );
}

/** First time on a touch screen: say once, quietly, what the corner buttons do. */
function useFirstHint(): [boolean, () => void] {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const touch = window.matchMedia('(hover: none)').matches;
    if (touch && !loadStored(HINT_KEY, z.boolean(), false)) setShow(true);
  }, []);
  const dismiss = () => {
    setShow(false);
    saveStored(HINT_KEY, true);
  };
  return [show, dismiss];
}

/** On a phone in the browser (not installed): once, a small tip that the app can run full screen. */
function useInstallTip(): [boolean, () => void] {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const phone = window.matchMedia('(pointer: coarse) and (max-width: 600px), (pointer: coarse) and (max-height: 600px)').matches;
    if (phone && !isStandalone() && !loadStored(INSTALL_TIP_KEY, z.boolean(), false)) setShow(true);
  }, []);
  const dismiss = () => {
    setShow(false);
    saveStored(INSTALL_TIP_KEY, true);
  };
  return [show, dismiss];
}

function InstallTip({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation('shell');
  const probe = useRef<HTMLDivElement>(null);
  const [roomy, setRoomy] = useState(false);
  useEffect(() => {
    const el = probe.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setRoomy(el.offsetHeight >= INSTALL_TIP_MIN_STAGE));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const open = () => {
    onDone();
    // The how-to lives in Settings (general section, at the end).
    window.dispatchEvent(new CustomEvent('cube:show-tab', { detail: 'colours' }));
    window.setTimeout(() => document.getElementById('install-hint')?.scrollIntoView({ block: 'center' }), 350);
  };
  const sizer = <div ref={probe} aria-hidden="true" className="pointer-events-none absolute inset-0" />;
  if (!roomy) return sizer;
  return (
    <>
      {sizer}
      <div
        role="note"
        className="absolute bottom-2 left-1/2 z-10 flex max-w-[calc(100%-16px)] -translate-x-1/2 items-center rounded-full border border-[var(--border)] bg-[color-mix(in_srgb,var(--surface)_90%,transparent)] pl-1 text-[13px] shadow-[var(--shadow)] backdrop-blur-sm"
      >
        <button type="button" onClick={open} className="flex h-11 min-w-0 items-center rounded-full px-3 font-semibold text-[var(--accent)]">
          <span className="truncate">{t('install.tip')}</span>
        </button>
        <button
          type="button"
          aria-label={t('install.tipDismiss')}
          onClick={onDone}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-[var(--muted)] hover:text-[var(--text)]"
        >
          <CloseIcon className="size-4" />
        </button>
      </div>
    </>
  );
}

export default function StageToolbar() {
  const { t } = useTranslation('shell');
  const cube = useCube();
  const { focus, setFocus } = useFocusView();
  const [hint, dismissHint] = useFirstHint();
  const [installTip, dismissInstallTip] = useInstallTip();
  const tap = (fn: () => void) => () => {
    if (hint) dismissHint();
    fn();
  };
  // The flat fallback picture (no WebGL) can't be turned, faded or viewed from elsewhere.
  if (!webglAvailable) return null;
  return (
    <>
      <div role="toolbar" aria-label={t('view.label')} className={`${PILL} left-2`}>
        <ToolButton
          label={cube.viewLocked ? t('view.unlock') : t('view.lock')}
          tip={cube.viewLocked ? t('view.tip.unlock') : t('view.tip.lock')}
          side="left"
          pressed={cube.viewLocked}
          keys={['lock']}
          onClick={tap(() => cube.setViewLocked(!cube.viewLocked))}
        >
          {cube.viewLocked ? <LockIcon className="size-5" /> : <UnlockIcon className="size-5" />}
        </ToolButton>
        {/* Always under the lock: see-through helps to understand how the layers move. */}
        <ToolButton
          label={cube.skeleton ? t('view.skeletonOn') : t('view.skeletonOff')}
          tip={cube.skeleton ? t('view.tip.skeletonOn') : t('view.tip.skeletonOff')}
          side="left"
          pressed={cube.skeleton}
          keys={['skeleton']}
          onClick={tap(() => cube.setSkeleton(!cube.skeleton))}
        >
          <SkeletonIcon className="size-5" />
        </ToolButton>
        <ToolButton
          label={focus ? t('focus.exit') : t('focus.enter')}
          tip={focus ? t('focus.exit') : t('focus.tip')}
          side="left"
          pressed={focus}
          keys={['focus']}
          onClick={tap(() => setFocus(!focus))}
        >
          {focus ? <ExitFocusIcon className="size-5" /> : <FocusIcon className="size-5" />}
        </ToolButton>
      </div>
      <div role="toolbar" aria-label={t('view.presetsLabel')} className={`${PILL} right-2`}>
        {PRESETS.map((p) => (
          <ToolButton
            key={p}
            label={t(`view.presets.${p}`)}
            tip={t(`view.presets.${p}`)}
            side="right"
            pressed={cube.viewPreset === p}
            keys={['nextView', 'prevView']}
            onClick={tap(() => cube.setViewPreset(p))}
          >
            <PresetIcon preset={p} className="size-[22px]" />
          </ToolButton>
        ))}
      </div>
      {hint && (
        <div
          role="note"
          className="absolute right-2 bottom-2 left-2 z-10 mx-auto flex max-w-[360px] items-start gap-1 rounded-2xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--surface)_90%,transparent)] py-1.5 pl-3 text-[13px] leading-snug shadow-[var(--shadow)] backdrop-blur-sm"
        >
          <ul className="flex min-w-0 flex-1 flex-col gap-1 py-1">
            <li className="flex items-center gap-2">
              <LockIcon className="size-4 shrink-0 text-[var(--accent)]" />
              {t('view.hint.lock')}
            </li>
            <li className="flex items-center gap-2">
              <SkeletonIcon className="size-4 shrink-0 text-[var(--accent)]" />
              {t('view.hint.skeleton')}
            </li>
            <li className="flex items-center gap-2">
              <PresetIcon preset="front-right" className="size-4 shrink-0 text-[var(--accent)]" />
              {t('view.hint.presets')}
            </li>
            <li className="flex items-center gap-2">
              <FocusIcon className="size-4 shrink-0 text-[var(--accent)]" />
              {t('view.hint.focus')}
            </li>
          </ul>
          <button
            type="button"
            aria-label={t('view.hint.dismiss')}
            onClick={dismissHint}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-[var(--muted)] hover:text-[var(--text)]"
          >
            <CloseIcon className="size-4" />
          </button>
        </div>
      )}
      {!hint && installTip && <InstallTip onDone={dismissInstallTip} />}
    </>
  );
}
