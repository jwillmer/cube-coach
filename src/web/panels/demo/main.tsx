// Dev-only harness for the learning panels (served by Vite at /panels-demo.html). Not part of
// the app: it wires the real providers, a cube view and a tab switcher around the panels.
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Pattern } from '@shared/patterns';
import '../../i18n';
import '../../index.css';
import CubeView from '../../cube3d/CubeView';
import { CubeProvider, useCube } from '../../state/cube';
import { PatternsProvider } from '../../state/patterns';
import { ProgressProvider } from '../../state/progress';
import { SettingsProvider, useSettings } from '../../state/settings';
import LearnPanel from '../LearnPanel';
import MinePanel from '../MinePanel';
import PatternsPanel from '../PatternsPanel';
import PlayerPanel from '../PlayerPanel';

const DEMO: Pattern = {
  id: 'demo/l2-right',
  source: 'builtin',
  stage: 'middle',
  name: 'Second layer: edge goes right',
  description: 'The edge on top belongs in the front-right slot.',
  setup: "F' U' F U R U R' U'",
  goal: 'solved',
  focus: ['FR'],
  steps: [
    { title: 'Move away', moves: "U R U' R'", explain: 'Turn the top away, then lift the right slot out.' },
    { title: 'Re-pair', moves: "U' F' U F", explain: 'Bring the front back down; the edge lands in its slot.' },
  ],
};

const TABS = ['learn', 'patterns', 'player', 'mine'] as const;
type Tab = (typeof TABS)[number];

function Shell() {
  const cube = useCube();
  const { settings } = useSettings();
  const [tab, setTab] = useState<Tab>((new URLSearchParams(location.search).get('tab') as Tab) || 'player');
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<string>).detail;
      if ((TABS as readonly string[]).includes(d)) setTab(d as Tab);
    };
    window.addEventListener('cube:show-tab', on);
    return () => window.removeEventListener('cube:show-tab', on);
  }, []);
  useEffect(() => {
    if (new URLSearchParams(location.search).has('demo')) cube.loadPattern(DEMO);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="flex h-dvh flex-col md:flex-row">
      <div className="h-[38dvh] shrink-0 bg-[var(--stage)] md:h-auto md:flex-1">
        <CubeView
          ref={cube.viewRef}
          facelets={cube.facelets}
          colours={settings.scheme.colours}
          body={settings.scheme.body}
          skeleton={cube.skeleton}
          focus={cube.focus}
          highlightMove={cube.highlightMove}
          onSwipeMove={(m) => void cube.turn(m)}
        />
      </div>
      <div className="flex min-h-0 flex-1 flex-col bg-[var(--surface)] md:max-w-[420px]">
        <nav className="flex gap-1 border-b border-[var(--border)] p-1">
          {TABS.map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`min-h-10 flex-1 rounded-lg text-sm font-semibold ${tab === t ? 'bg-[var(--surface-2)]' : 'text-[var(--muted)]'}`}
            >
              {t}
            </button>
          ))}
          <button onClick={() => cube.loadPattern(DEMO)} className="min-h-10 rounded-lg px-2 text-sm">
            demo
          </button>
        </nav>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {tab === 'learn' && <LearnPanel />}
          {tab === 'patterns' && <PatternsPanel />}
          {tab === 'player' && <PlayerPanel />}
          {tab === 'mine' && <MinePanel />}
        </div>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SettingsProvider>
      <PatternsProvider>
        <ProgressProvider>
          <CubeProvider>
            <Shell />
          </CubeProvider>
        </ProgressProvider>
      </PatternsProvider>
    </SettingsProvider>
  </StrictMode>,
);
