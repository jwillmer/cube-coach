// Page shell: providers, layout (bottom sheet on phones, side panel on wide screens), the
// cube stage with its move bar, and the global keyboard shortcuts.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Drawer } from 'vaul';
import { z } from 'zod';
import CubeView from './cube3d/CubeView';
import LearnPanel from './panels/LearnPanel';
import PatternsPanel from './panels/PatternsPanel';
import PlayerPanel from './panels/PlayerPanel';
import { useRelay } from './relay/useRelay';
import ErrorBoundary from './shell/ErrorBoundary';
import Header from './shell/Header';
import { useKeyboardShortcuts, useMediaQuery, useViewportHeight } from './shell/hooks';
import MorePanel, { MORE_SECTIONS } from './shell/MorePanel';
import MoveBar from './shell/MoveBar';
import SetupPanel from './shell/SetupPanel';
import Tabs, { TABS } from './shell/Tabs';
import { CubeProvider, useCube } from './state/cube';
import { PatternsProvider } from './state/patterns';
import { ProgressProvider } from './state/progress';
import { SettingsProvider, useSettings } from './state/settings';
import { loadStored, saveStored } from './storage';

const UI_KEY = 'ui.v1';
const UiSchema = z.object({ tab: z.enum(TABS), more: z.enum(MORE_SECTIONS) });
type Ui = z.infer<typeof UiSchema>;

/** Wide screens and phones on their side: cube left, panel right. */
const WIDE_QUERY = '(min-width: 900px), (orientation: landscape) and (min-width: 560px)';

/** Bottom-sheet snap points: tabs only / half / almost full. */
const SNAP_POINTS: (string | number)[] = ['150px', 0.5, 0.94];
const SHEET_CHROME = 92; // handle + tab row, px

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
        className="absolute inset-0"
      />
    </div>
  );
}

function Panel({ ui, setUi }: { ui: Ui; setUi: (u: Partial<Ui>) => void }) {
  // A new tab starts at its top, not at the scroll position the previous tab was left at.
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (ref.current?.parentElement) ref.current.parentElement.scrollTop = 0;
  }, [ui.tab, ui.more]);
  return (
    <div ref={ref} id="main-tabpanel" role="tabpanel" aria-labelledby={`tab-${ui.tab}`} className="pb-[max(24px,env(safe-area-inset-bottom))]">
      <ErrorBoundary key={ui.tab === 'more' ? `more-${ui.more}` : ui.tab}>
      {ui.tab === 'learn' && <LearnPanel />}
      {ui.tab === 'patterns' && <PatternsPanel />}
      {ui.tab === 'player' && <PlayerPanel />}
      {ui.tab === 'setup' && <SetupPanel />}
      {ui.tab === 'more' && <MorePanel section={ui.more} onSection={(more) => setUi({ more })} />}
      </ErrorBoundary>
    </div>
  );
}

function MobileSheet({
  tabs,
  snap,
  setSnap,
  vh,
  children,
}: {
  tabs: ReactNode;
  snap: string | number | null;
  setSnap: (s: string | number | null) => void;
  vh: number;
  children: ReactNode;
}) {
  const { t } = useTranslation('shell');
  const visible = snapPx(snap, vh);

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
      snapPoints={SNAP_POINTS}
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
          <div className="shrink-0 px-3 pb-2">{tabs}</div>
          <div
            data-vaul-no-drag
            className="overflow-y-auto overscroll-contain px-4 pt-3"
            // No bottom padding here: the panel pads itself, and padding on the scroller would
            // leave a gap under the player's sticky controls.
            style={{ height: Math.max(0, visible - SHEET_CHROME) }}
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
  const wide = useMediaQuery(WIDE_QUERY);
  const vh = useViewportHeight();
  const [snap, setSnap] = useState<string | number | null>(SNAP_POINTS[1]!);

  const [ui, setUiState] = useState<Ui>(() => loadStored(UI_KEY, UiSchema, { tab: 'learn', more: 'colours' }));
  const setUi = (patch: Partial<Ui>) => setUiState((u) => ({ ...u, ...patch }));
  useEffect(() => {
    saveStored(UI_KEY, ui);
  }, [ui]);

  // Picking a pattern in the library takes you to the player.
  const patternId = cube.player.pattern?.id ?? null;
  useEffect(() => {
    if (patternId) setUiState((u) => (u.tab === 'patterns' ? { ...u, tab: 'player' } : u));
  }, [patternId]);

  // Panels ask for another tab with showTab() (a 'cube:show-tab' window event): a main tab id,
  // or a section of the More tab.
  useEffect(() => {
    const on = (e: Event) => {
      const target = (e as CustomEvent<string>).detail;
      if ((TABS as readonly string[]).includes(target)) setUi({ tab: target as Ui['tab'] });
      else if ((MORE_SECTIONS as readonly string[]).includes(target)) setUi({ tab: 'more', more: target as Ui['more'] });
      else return;
      setSnap((s) => (s === SNAP_POINTS[0] ? SNAP_POINTS[1]! : s));
    };
    window.addEventListener('cube:show-tab', on);
    return () => window.removeEventListener('cube:show-tab', on);
  }, []);

  const openLegend = () => {
    setUi({ tab: 'more', more: 'legend' });
    if (snap === SNAP_POINTS[0]) setSnap(SNAP_POINTS[1]!);
  };
  const tabs = <Tabs tab={ui.tab} onTab={(tab) => setUi({ tab })} badge={{ player: !!patternId }} />;

  if (wide) {
    return (
      <div className="flex h-dvh flex-col pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]">
        <div className="pt-[env(safe-area-inset-top)]">
          <Header onLegend={openLegend} />
        </div>
        <div className="flex min-h-0 flex-1">
          <section className="flex min-w-0 flex-1 flex-col pb-[env(safe-area-inset-bottom)]">
            <CubeStage />
            <MoveBar />
          </section>
          <aside className="flex w-[min(440px,48vw)] shrink-0 flex-col border-l border-[var(--border)] bg-[var(--surface)]">
            <div className="shrink-0 p-3">{tabs}</div>
            <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-2">
              <Panel ui={ui} setUi={setUi} />
            </div>
          </aside>
        </div>
      </div>
    );
  }

  // Portrait phone: the cube owns the space above the sheet (but never shrinks below the
  // middle snap point — the full sheet simply covers it).
  const sheetTop = snap === SNAP_POINTS[2] ? snapPx(SNAP_POINTS[1]!, vh) : snapPx(snap, vh);
  const cubeArea = Math.max(220, vh - sheetTop);
  return (
    <div className="flex h-dvh flex-col pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]">
      <div className="flex flex-col pt-[env(safe-area-inset-top)]" style={{ height: cubeArea }}>
        <Header onLegend={openLegend} />
        <CubeStage />
        <MoveBar />
      </div>
      <MobileSheet tabs={tabs} snap={snap} setSnap={setSnap} vh={vh}>
        <Panel ui={ui} setUi={setUi} />
      </MobileSheet>
    </div>
  );
}

export default function App() {
  return (
    <SettingsProvider>
      <PatternsProvider>
        <ProgressProvider>
          <CubeProvider>
            <Shell />
          </CubeProvider>
        </ProgressProvider>
      </PatternsProvider>
    </SettingsProvider>
  );
}
