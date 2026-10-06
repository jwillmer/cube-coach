// Page shell: providers, the mode switch, layout (bottom sheet on phones, side panel on wide
// screens), the cube stage with its view toolbar and move bar, settings and keyboard shortcuts.
// The focus view drops the panel and shrinks the header, for solving with a real cube in hand.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import * as Dialog from '@radix-ui/react-dialog';
import { Drawer } from 'vaul';
import CubeView from './cube3d/CubeView';
import LearnPanel from './panels/LearnPanel';
import PatternsPanel from './panels/PatternsPanel';
import { useRelay } from './relay/useRelay';
import { z } from 'zod';
import { loadStored, saveStored } from './storage';
import { useBackLayer } from './shell/backNav';
import ErrorBoundary from './shell/ErrorBoundary';
import { FocusViewProvider, useFocusView } from './shell/focusView';
import Header, { FocusBar } from './shell/Header';
import { useKeyboardShortcuts, useMediaQuery, useViewportHeight } from './shell/hooks';
import MoveButtons from './shell/MoveButtons';
import { MoveBarProvider, useMoveBar } from './shell/moveBar';
import MiniPlayer from './shell/MiniPlayer';
import MyCubePanel from './shell/MyCubePanel';
import ScoreLine from './shell/ScoreLine';
import SettingsSheet, { SETTINGS_SECTIONS, type SettingsSection } from './shell/SettingsSheet';
import StageToolbar from './shell/StageToolbar';
import { CubeProvider, MODES, useCube } from './state/cube';
import { PatternsProvider } from './state/patterns';
import { ProgressProvider } from './state/progress';
import { ScoreProvider } from './state/score';
import { SettingsProvider, useSettings } from './state/settings';
import type { Mode } from './state/types';

/** Wide screens and phones on their side: cube left, panel right. */
const WIDE_QUERY = '(min-width: 900px), (orientation: landscape) and (min-width: 560px)';

/** Bottom-sheet snap points: just the handle / middle / almost full. The middle point is half
 *  the screen, or nearly three quarters with a step player open (so its whole current step fits above the player
 *  controls; the cube shrinks a little for it) — but never so high that the cube gets less than
 *  MIN_STAGE px between the header and the move bar. */
const SHEET_CHROME = 32; // the handle bar, px — all that shows of a collapsed sheet
const SNAP_HIGH = 0.92;
const MID_FRACTION = 0.5;
const MID_FRACTION_PLAYER = 0.72;
const MIN_STAGE = 200; // px of cube between header and move bar at the middle snap point
const MIN_STAGE_PLAYER = 150; // …while watching a player, where the step text matters more
const HEADER_H = 60;
type SnapLevel = 0 | 1 | 2;
/** Per mode: was the sheet left collapsed to its handle? */
const COLLAPSED_KEY = 'sheet.collapsed.v1';
const collapsedSchema = z.record(z.string(), z.boolean());

/** env(safe-area-inset-bottom) in px (an installed iPhone app has its home bar there). */
function useSafeBottom(): number {
  const [px, setPx] = useState(0);
  useLayoutEffect(() => {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;padding-bottom:env(safe-area-inset-bottom)';
    document.body.appendChild(probe);
    setPx(parseFloat(getComputedStyle(probe).paddingBottom) || 0);
    probe.remove();
  }, []);
  return px;
}

function snapPx(snap: string | number | null, vh: number): number {
  if (typeof snap === 'string') return parseFloat(snap);
  return (snap ?? 0.5) * vh;
}

function CubeStage() {
  const cube = useCube();
  const { scheme } = useSettings().settings;
  return (
    <div className="stage-glow relative min-h-0 flex-1 touch-none">
      <CubeView
        ref={cube.viewRef}
        facelets={cube.facelets}
        colours={scheme.colours}
        body={scheme.body}
        skeleton={cube.skeleton}
        focus={cube.focus}
        highlightMove={cube.highlightMove}
        onSwipeMove={(m) => void cube.turn(m).catch(() => undefined)}
        interactive={!cube.player.playing}
        lockView={cube.viewLocked}
        viewPreset={cube.viewPreset ?? undefined}
        onViewPresetChange={cube.syncViewPreset}
        className="absolute inset-0"
      />
      <StageToolbar />
    </div>
  );
}

function StageColumn({ onBarHeight, miniPlayer = false }: { onBarHeight?: (h: number) => void; miniPlayer?: boolean }) {
  const moveBar = useMoveBar();
  const { player } = useCube();
  // The full player is out of sight: keep its controls here, under the cube.
  const mini = miniPlayer && player.pattern !== null;
  const bar = moveBar.visible || mini;
  // Report the move bar's height, so the phone layout can keep the cube big enough above it.
  const barRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = barRef.current;
    if (!onBarHeight) return;
    if (!el) {
      onBarHeight(0);
      return;
    }
    const ro = new ResizeObserver(() => onBarHeight(el.offsetHeight));
    ro.observe(el);
    onBarHeight(el.offsetHeight);
    return () => ro.disconnect();
  }, [bar, onBarHeight]);
  return (
    <>
      <CubeStage />
      {bar && (
        <div ref={barRef} className="shrink-0">
          {mini && <MiniPlayer />}
          {moveBar.visible && (
            <>
              <ScoreLine />
              <MoveButtons />
            </>
          )}
        </div>
      )}
    </>
  );
}

function ModePanel({ mode }: { mode: Mode }) {
  // A new mode starts at its top, not at the scroll position the previous one was left at.
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (ref.current?.parentElement) ref.current.parentElement.scrollTop = 0;
  }, [mode]);
  return (
    <div ref={ref} id="mode-panel" role="tabpanel" aria-labelledby={`mode-${mode}`} className="pb-[max(24px,env(safe-area-inset-bottom))]">
      <ErrorBoundary key={mode}>
        {mode === 'learn' && <LearnPanel />}
        {mode === 'patterns' && <PatternsPanel />}
        {mode === 'mycube' && <MyCubePanel />}
      </ErrorBoundary>
    </div>
  );
}

const noop = () => {};

const TABBABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Radix's dialog content always loops Tab inside itself, even when it is not modal. At the
 * sheet's first or last control, keep the key from reaching it so Tab moves on to the cube and
 * its move bar, as on any other part of the page.
 */
function letTabLeave(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return;
  const tabbable = [...e.currentTarget.querySelectorAll<HTMLElement>(TABBABLE)].filter((el) => el.getClientRects().length > 0);
  const edge = e.shiftKey ? tabbable[0] : tabbable[tabbable.length - 1];
  if (edge && document.activeElement === edge) e.stopPropagation();
}

function MobileSheet({
  snapPoints,
  snap,
  setSnap,
  vh,
  collapsed,
  onToggle,
  title,
  children,
}: {
  snapPoints: (string | number)[];
  snap: string | number | null;
  setSnap: (s: string | number | null) => void;
  vh: number;
  collapsed: boolean;
  /** A tap on the handle: collapse to it, or back to the height it had. */
  onToggle: () => void;
  /** The mode's name, shown on the handle while collapsed. */
  title: string;
  children: ReactNode;
}) {
  const { t } = useTranslation('shell');
  const visible = snapPx(snap, vh);
  const bodyH = Math.max(0, visible - SHEET_CHROME);
  // A drag that starts on the handle must not also count as a tap.
  const downY = useRef<number | null>(null);

  return (
    <Drawer.Root
      open
      modal={false}
      dismissible={false}
      noBodyStyles
      snapPoints={snapPoints}
      activeSnapPoint={snap}
      setActiveSnapPoint={setSnap}
    >
      {/* The sheet is never modal, but vaul 1.1 does not pass `modal={false}` on to the Radix
          Dialog it wraps, so Radix would still hide the cube, header and move bar from screen
          readers (aria-hidden), trap focus in the sheet and block scrolling outside it. A
          non-modal Dialog root here takes over the dialog context for the content below; vaul
          keeps its own context for the drag and snap points. Esc and Back are handled by the app
          (useBackLayer), and the sheet never closes, so its open-change is ignored. */}
      <Dialog.Root open modal={false} onOpenChange={noop}>
        <Drawer.Portal>
          <Drawer.Content
            aria-describedby="sheet-description"
            onOpenAutoFocus={(e) => e.preventDefault()}
            onKeyDownCapture={letTabLeave}
            className="fixed inset-x-0 bottom-0 z-20 flex h-dvh flex-col rounded-t-[24px] border-t border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shadow-[0_-8px_28px_-20px_rgb(0_0_0/0.5)] outline-none"
          >
            <Drawer.Title className="sr-only">{t('sheet.title')}</Drawer.Title>
            <Drawer.Description id="sheet-description" className="sr-only">
              {t('sheet.description')}
            </Drawer.Description>
            <button
              type="button"
              data-sheet-handle=""
              aria-expanded={!collapsed}
              aria-label={collapsed ? t('sheet.expand', { mode: title }) : t('sheet.collapse')}
              onPointerDown={(e) => (downY.current = e.clientY)}
              onClick={(e) => {
                const moved = downY.current !== null && e.detail > 0 && Math.abs(e.clientY - downY.current) > 6;
                downY.current = null;
                if (!moved) onToggle();
              }}
              className="relative flex shrink-0 items-center justify-center rounded-t-[24px] outline-offset-[-3px]"
              style={{ height: SHEET_CHROME }}
            >
              <span aria-hidden="true" className="h-1.5 w-12 rounded-full bg-[var(--border)]" />
              {collapsed && (
                <span aria-hidden="true" className="absolute left-5 font-display text-[14px] font-semibold text-[var(--muted)]">
                  {title}
                </span>
              )}
            </button>
            <div
              data-vaul-no-drag
              className="overflow-y-auto overscroll-contain px-4 pt-1"
              // No bottom padding here: the panel pads itself, and padding on the scroller would
              // leave a gap under the player's sticky controls.
              // data-sheet-body: panels can size themselves to what is visible (the player's step card).
              data-sheet-body=""
              style={{ height: bodyH }}
            >
              {children}
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Dialog.Root>
    </Drawer.Root>
  );
}

function Shell() {
  useRelay();
  useKeyboardShortcuts();
  const { t } = useTranslation('shell');
  const cube = useCube();
  const { mode, setMode } = cube;
  const { focus, setFocus } = useFocusView();
  const safeBottom = useSafeBottom();
  const wide = useMediaQuery(WIDE_QUERY);
  const vh = useViewportHeight();
  const moveBar = useMoveBar();
  const [barH, setBarH] = useState(0);
  const roomyPlayer = moveBar.playerOpen && !moveBar.visible;
  const midPx = Math.round(
    Math.max(vh * 0.3, Math.min(vh * (roomyPlayer ? MID_FRACTION_PLAYER : MID_FRACTION), vh - HEADER_H - barH - (roomyPlayer ? MIN_STAGE_PLAYER : MIN_STAGE))),
  );
  const lowPx = SHEET_CHROME + Math.round(safeBottom);
  const snapPoints = useMemo<(string | number)[]>(() => [`${lowPx}px`, `${midPx}px`, SNAP_HIGH], [lowPx, midPx]);
  // Collapsed or not is remembered per mode (the user's choice: a drag or a tap on the handle).
  const collapsedByMode = useRef<Record<string, boolean>>(loadStored(COLLAPSED_KEY, collapsedSchema, {}));
  const rememberCollapsed = useCallback((m: Mode, on: boolean) => {
    if ((collapsedByMode.current[m] ?? false) === on) return;
    collapsedByMode.current = { ...collapsedByMode.current, [m]: on };
    saveStored(COLLAPSED_KEY, collapsedByMode.current);
  }, []);
  // Kept as a level, so the middle point can move (player open or not) without losing the place.
  const [level, setLevel] = useState<SnapLevel>(() => (collapsedByMode.current[mode] ? 0 : 1));
  // The height a tap on the collapsed handle goes back to.
  const lastOpen = useRef<1 | 2>(1);
  if (level !== 0) lastOpen.current = level;
  const snap = snapPoints[level]!;
  const setSnap = useCallback(
    (s: string | number | null) => {
      const i = s === null ? 1 : snapPoints.indexOf(s);
      if (i < 0) return;
      setLevel(i as SnapLevel);
      rememberCollapsed(mode, i === 0);
    },
    [snapPoints, mode, rememberCollapsed],
  );
  const toggleSheet = useCallback(() => {
    const next: SnapLevel = level === 0 ? lastOpen.current : 0;
    setLevel(next);
    rememberCollapsed(mode, next === 0);
  }, [level, mode, rememberCollapsed]);
  const [settings, setSettings] = useState<SettingsSection | null>(null);
  const lastSection = useRef<SettingsSection>('colours');

  const openSettings = useCallback(
    (s?: SettingsSection) => {
      if (s) lastSection.current = s;
      setSettings(lastSection.current);
      setFocus(false);
    },
    [setFocus],
  );
  const closeSettings = useCallback(() => setSettings(null), []);

  // Back button: settings closes first, then any mode returns to Learn.
  useBackLayer(mode !== 'mycube', () => setMode('mycube')); // My cube is home
  useBackLayer(settings !== null, closeSettings);
  useBackLayer(focus, () => setFocus(false));

  // A new mode opens the sheet as the user last left it in that mode.
  const firstMode = useRef(true);
  useEffect(() => {
    if (firstMode.current) {
      firstMode.current = false;
      return;
    }
    const collapsed = collapsedByMode.current[mode] ?? false;
    setLevel((l) => (collapsed ? 0 : l === 0 ? 1 : l));
  }, [mode]);
  // Opening a player lifts a pulled-down sheet too, so its current step is readable.
  useEffect(() => {
    if (moveBar.playerOpen) setLevel((l) => (l === 0 ? 1 : l));
  }, [moveBar.playerOpen]);

  // Panels ask for another place with showTab() (a 'cube:show-tab' window event): a mode, or a
  // settings section. Legacy v0.1 tab ids map onto the new layout.
  useEffect(() => {
    const on = (e: Event) => {
      const target = (e as CustomEvent<string>).detail;
      if ((MODES as readonly string[]).includes(target)) setMode(target as Mode);
      else if (target === 'setup') setMode('mycube');
      else if ((SETTINGS_SECTIONS as readonly string[]).includes(target)) openSettings(target as SettingsSection);
      else if (target === 'more') openSettings();
      else return;
      setFocus(false);
      setLevel((l) => (l === 0 ? 1 : l));
    };
    window.addEventListener('cube:show-tab', on);
    return () => window.removeEventListener('cube:show-tab', on);
  }, [setMode, openSettings, setFocus]);

  const header = focus ? (
    <FocusBar onExit={() => setFocus(false)} />
  ) : (
    <Header onLegend={() => openSettings('legend')} onSettings={() => openSettings()} />
  );
  const sheet = settings && (
    <SettingsSheet
      section={settings}
      onSection={(s) => {
        setSettings(s);
        lastSection.current = s;
      }}
      onClose={closeSettings}
      wide={wide}
    />
  );

  if (wide) {
    return (
      <div className="flex h-dvh flex-col pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]">
        <div className="pt-[env(safe-area-inset-top)]">{header}</div>
        <div className="flex min-h-0 flex-1">
          <section className="flex min-w-0 flex-1 flex-col pb-[env(safe-area-inset-bottom)]">
            <StageColumn miniPlayer={focus} />
          </section>
          {!focus && (
            <aside className="flex w-[min(440px,48vw)] shrink-0 xl:w-[clamp(500px,40vw,760px)] xl:px-3 xl:[zoom:1.08] 2xl:px-5 2xl:[zoom:1.18] flex-col border-l border-[var(--border)] bg-[var(--surface)]">
              <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-5">
                <ModePanel mode={mode} />
              </div>
            </aside>
          )}
        </div>
        {sheet}
      </div>
    );
  }

  // Portrait phone in the focus view: header bar, cube and move bar — nothing else.
  if (focus) {
    return (
      <div className="flex h-dvh flex-col pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]">
        {header}
        <StageColumn onBarHeight={setBarH} miniPlayer />
        {sheet}
      </div>
    );
  }

  // Portrait phone: the cube owns the space above the sheet (but never shrinks below the
  // middle snap point — the full sheet simply covers it).
  const sheetTop = level === 2 ? snapPx(snapPoints[1]!, vh) : snapPx(snap, vh);
  const cubeArea = Math.max(HEADER_H + MIN_STAGE_PLAYER, vh - sheetTop);
  return (
    <div className="flex h-dvh flex-col pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]">
      <div className="flex flex-col pt-[env(safe-area-inset-top)]" style={{ height: cubeArea }}>
        {header}
        <StageColumn onBarHeight={setBarH} miniPlayer={level === 0 && moveBar.playerOpen} />
      </div>
      <MobileSheet
        snapPoints={snapPoints}
        snap={snap}
        setSnap={setSnap}
        vh={vh}
        collapsed={level === 0}
        onToggle={toggleSheet}
        title={t(`modes.${mode}`)}
      >
        <ModePanel mode={mode} />
      </MobileSheet>
      {sheet}
    </div>
  );
}

export default function App() {
  return (
    <SettingsProvider>
      <PatternsProvider>
        <ProgressProvider>
          <CubeProvider>
            <ScoreProvider>
              <MoveBarProvider>
                <FocusViewProvider>
                  <Shell />
                </FocusViewProvider>
              </MoveBarProvider>
            </ScoreProvider>
          </CubeProvider>
        </ProgressProvider>
      </PatternsProvider>
    </SettingsProvider>
  );
}
