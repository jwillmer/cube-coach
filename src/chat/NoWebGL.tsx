// The chat bundle's stand-in for src/web/cube3d/NoWebGL.tsx (swapped in by vite.app.config.ts):
// same exports, but a plain unfolded net in the chat view's colours instead of the page's
// i18n- and settings-driven thumbnails.
import { Component, type ReactNode } from 'react';
import type { Face, Facelets } from '@shared/cube';

/** True if this browser can create a WebGL context at all. Checked once. */
export const webglAvailable: boolean = (() => {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
})();

let netColours: Partial<Record<Face, string>> = {};
let netBody = '#111';

/** The chat view sets the sticker colours before it renders the cube. */
export function setFlatCubeColours(colours: Partial<Record<Face, string>>, body: string) {
  netColours = colours;
  netBody = body;
}

// Facelets are URFDLB, 9 each; where each face sits in the net (in sticker units).
const NET: [Face, number, number][] = [
  ['U', 3, 0],
  ['R', 6, 3],
  ['F', 3, 3],
  ['D', 3, 6],
  ['L', 0, 3],
  ['B', 9, 3],
];

export function FlatCube({ facelets }: { facelets: Facelets }) {
  return (
    <div style={{ display: 'flex', height: '100%', width: '100%', alignItems: 'center', justifyContent: 'center', padding: 12, boxSizing: 'border-box' }}>
      <svg viewBox="-0.2 -0.2 12.4 9.4" style={{ width: '100%', maxWidth: 360, maxHeight: '100%' }} role="img" aria-label={facelets}>
        {NET.map(([, x0, y0], f) => (
          <g key={f}>
            <rect x={x0 - 0.05} y={y0 - 0.05} width={3.1} height={3.1} rx={0.2} fill={netBody} />
            {Array.from({ length: 9 }, (_, i) => (
              <rect
                key={i}
                x={x0 + (i % 3) + 0.08}
                y={y0 + Math.floor(i / 3) + 0.08}
                width={0.84}
                height={0.84}
                rx={0.12}
                fill={netColours[facelets[f * 9 + i] as Face] ?? '#888'}
              />
            ))}
          </g>
        ))}
      </svg>
    </div>
  );
}

/** Catches a WebGL failure that only shows up while the 3D view starts, and shows the flat cube. */
export class WebGLBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
