// Dev-only playground for CubeView (served by Vite at /cube3d-demo.html). Not part of the app.
import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { SOLVED, applyMoves, type PieceId } from '@shared/cube';
import CubeView from './CubeView';
import type { CubeViewHandle, FaceColours } from './types';

const COLOURS: FaceColours = {
  U: '#ffffff',
  R: '#d0202a',
  F: '#1fa34a',
  D: '#ffd500',
  L: '#ff7a00',
  B: '#1f5fd6',
};
const FOCUS: PieceId[] = ['UF', 'UFR'];
const MOVES = ['R', "R'", 'U', "U'", 'F', 'M', 'E', 'S', 'Rw', 'x', 'y', 'R2'];
const HIGHLIGHTS = ['', 'R', "R'", 'U', "U'", 'F', 'L', 'D', 'B', 'M', "E'", 'S', 'U2', 'Rw', 'y'];

function Demo() {
  const view = useRef<CubeViewHandle>(null);
  const [facelets, setFacelets] = useState(SOLVED);
  const [skeleton, setSkeleton] = useState(false);
  const [highlight, setHighlight] = useState('');
  const [log, setLog] = useState<string[]>([]);
  const busy = useRef(false);

  async function play(move: string, source: string) {
    if (busy.current) return;
    busy.current = true;
    setLog((l) => [`${source}: ${move}`, ...l].slice(0, 12));
    await view.current?.animateMove(move, 280);
    setFacelets((f) => applyMoves(f, [move]));
    busy.current = false;
  }

  const btn = { minHeight: 44, minWidth: 44, padding: '0 10px', margin: 3, borderRadius: 8, border: '1px solid #444', background: '#24272e', color: '#eee', fontSize: 16 } as const;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100dvh' }}>
      <div style={{ flex: 1, minHeight: 0 }} data-testid="cube">
        <CubeView
          ref={view}
          facelets={facelets}
          colours={COLOURS}
          body="#111"
          skeleton={skeleton}
          focus={FOCUS}
          highlightMove={highlight || null}
          onSwipeMove={(m) => void play(m, 'swipe')}
        />
      </div>
      <div style={{ padding: 8 }}>
        {MOVES.map((m) => (
          <button key={m} style={btn} onClick={() => void play(m, 'button')}>
            {m}
          </button>
        ))}
        <button style={btn} onClick={() => setFacelets(SOLVED)}>reset</button>
        <button style={btn} onClick={() => view.current?.resetView()}>view</button>
        <label style={{ margin: 6 }}>
          <input type="checkbox" checked={skeleton} onChange={(e) => setSkeleton(e.target.checked)} data-testid="skeleton" /> skeleton
        </label>
        <select value={highlight} onChange={(e) => setHighlight(e.target.value)} style={btn} data-testid="highlight">
          {HIGHLIGHTS.map((h) => (
            <option key={h} value={h}>{h || 'no highlight'}</option>
          ))}
        </select>
        <pre data-testid="log" style={{ margin: 4, fontSize: 12, maxHeight: 80, overflow: 'auto' }}>{log.join('\n')}</pre>
        <div data-testid="facelets" style={{ fontSize: 10, wordBreak: 'break-all', opacity: 0.6 }}>{facelets}</div>
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Demo />);
