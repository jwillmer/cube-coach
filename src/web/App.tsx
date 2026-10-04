// Page shell: providers, the mode switch, layout (bottom sheet on phones, side panel on wide
// screens), the cube stage with its view toolbar and move bar, settings and keyboard shortcuts.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Drawer } from 'vaul';
import CubeView from './cube3d/CubeView';
import LearnPanel from './panels/LearnPanel';
import PatternsPanel from './panels/PatternsPanel';
import { useRelay } from './relay/useRelay';
import { useBackLayer } from './shell/backNav';
import ErrorBoundary from './shell/ErrorBoundary';
import Header from './shell/Header';
import { useKeyboardShortcuts, useMediaQuery, useViewportHeight } from './shell/hooks';
import MoveButtons from './shell/MoveButtons';
import { MoveBarProvider, useMoveBar } from './shell/moveBar';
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

/** Bottom-sheet snap points: panel heading only / middle / almost full. The middle point is half
 *  the screen, or nearly three quarters with a step player open (so its whole current step fits above the player
 *  controls; the cube shrinks a little for it) — but never so high that the cube gets less than
 *  MIN_STAGE px between the header and the move bar. */
const SNAP_LOW = '112px';
const SNAP_HIGH = 0.92;
const MID_FRACTION = 0.5;
const MID_FRACTION_PLAYER = 0.72;
const MIN_STAGE = 200; // px of cube between header and move bar at the middle snap point
const MIN_STAGE_PLAYER = 150; // …while watching a player, where the step text matters more
const HEADER_H = 60;
type SnapLevel = 0 | 1 | 2;
const SHEET_CHROME = 24; // drag handle, px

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

function StageColumn({ onBarHeight }: { onBarHeight?: (h: number) => void }) {
  const moveBar = useMoveBar();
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
  }, [moveBar.visible, onBarHeight]);
  return (
    <>
      <CubeStage />
      {moveBar.visible && (
        <div ref={barRef} className="shrink-0">
          <ScoreLine />
          <MoveButtons />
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

function MobileSheet({
  snapPoints,
  snap,
  setSnap,
  vh,
  children,
}: {
  snapPoints: (string | number)[];
  snap: string | number | null;
  setSnap: (s: string | number | null) => void;
  vh: number;
  children: ReactNode;
}) {
  const { t } = useTranslation('shell');
  const visible = snapPx(snap, vh);
  const bodyH = Math.max(0, visible - SHEET_CHROME);

  // vaul does not pass `modal={false}` on to Radix Dialog, which then hides the rest of the page
  // (the cube and its move bar) from screen readers with aria-hidden. The sheet is never modal,
  // so undo that whenever it happens.
  useEffect(() => {
    const root = document.getElementById('root');
    if (!root) return;
    const unhide = () => {
      if (root.hasAttribute('aria-hidden')) {
        root.removeAttribute('aria-hidden');
        root.removeAttribute('data-aria-hidden');
      }
    };
    unhide();
    const mo = new MutationObserver(unhide);
    mo.observe(root, { attributes: true, attributeFilter: ['aria-hidden'] });
    return () => mo.disconnect();
  }, []);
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
      <Drawer.Portal>
        <Drawer.Content
          aria-describedby="sheet-description"
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="fixed inset-x-0 bottom-0 z-20 flex h-dvh flex-col rounded-t-[24px] border-t border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shadow-[0_-8px_28px_-20px_rgb(0_0_0/0.5)] outline-none"
        >
          <Drawer.Title className="sr-only">{t('sheet.title')}</Drawer.Title>
          <Drawer.Description id="sheet-description" className="sr-only">
            {t('sheet.description')}
          </Drawer.Description>
          <div className="flex h-6 shrink-0 items-center justify-center">
            <Drawer.Handle className="!h-1.5 !w-12 !bg-[var(--border)]" />
          </div>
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
    </Drawer.Root>
  );
}

function Shell() {
  useRelay();
  useKeyboardShortcuts();
  const cube = useCube();
  const { mode, setMode } = cube;
  const wide = useMediaQuery(WIDE_QUERY);
  const vh = useViewportHeight();
  const moveBar = useMoveBar();
  const [barH, setBarH] = useState(0);
  const roomyPlayer = moveBar.playerOpen && !moveBar.visible;
  const midPx = Math.round(
    Math.max(vh * 0.3, Math.min(vh * (roomyPlayer ? MID_FRACTION_PLAYER : MID_FRACTION), vh - HEADER_H - barH - (roomyPlayer ? MIN_STAGE_PLAYER : MIN_STAGE))),
  );
  const snapPoints = useMemo<(string | number)[]>(() => [SNAP_LOW, `${midPx}px`, SNAP_HIGH], [midPx]);
  // Kept as a level, so the middle point can move (player open or not) without losing the place.
  const [level, setLevel] = useState<SnapLevel>(1);
  const snap = snapPoints[level]!;
  const setSnap = useCallback(
    (s: string | number | null) => {
      const i = s === null ? 1 : snapPoints.indexOf(s);
      if (i >= 0) setLevel(i as SnapLevel);
    },
    [snapPoints],
  );
  const [settings, setSettings] = useState<SettingsSection | null>(null);
  const lastSection = useRef<SettingsSection>('colours');

  const openSettings = useCallback((s?: SettingsSection) => {
    if (s) lastSection.current = s;
    setSettings(lastSection.current);
  }, []);
  const closeSettings = useCallback(() => setSettings(null), []);

  // Back button: settings closes first, then any mode returns to Learn.
  useBackLayer(mode !== 'mycube', () => setMode('mycube')); // My cube is home
  useBackLayer(settings !== null, closeSettings);

  // A new mode shows its panel: lift the sheet if it was pulled down to the handle.
  useEffect(() => {
    setLevel((l) => (l === 0 ? 1 : l));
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
      setLevel((l) => (l === 0 ? 1 : l));
    };
    window.addEventListener('cube:show-tab', on);
    return () => window.removeEventListener('cube:show-tab', on);
  }, [setMode, openSettings]);

  const header = <Header onLegend={() => openSettings('legend')} onSettings={() => openSettings()} />;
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
            <StageColumn />
          </section>
          <aside className="flex w-[min(440px,48vw)] shrink-0 xl:w-[clamp(500px,40vw,760px)] xl:px-3 xl:[zoom:1.08] 2xl:px-5 2xl:[zoom:1.18] flex-col border-l border-[var(--border)] bg-[var(--surface)]">
            <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-5">
              <ModePanel mode={mode} />
            </div>
          </aside>
        </div>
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
        <StageColumn onBarHeight={setBarH} />
      </div>
      <MobileSheet snapPoints={snapPoints} snap={snap} setSnap={setSnap} vh={vh}>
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
                <Shell />
              </MoveBarProvider>
            </ScoreProvider>
          </CubeProvider>
        </ProgressProvider>
      </PatternsProvider>
    </SettingsProvider>
  );
}
