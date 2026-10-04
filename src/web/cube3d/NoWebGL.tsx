// Fallback when the browser can't create a WebGL context (hardware acceleration off, blocked
// driver, …): a flat picture of the cube from the front-top and front-bottom, so the rest of the
// page keeps working. No swipe-to-turn here — the move buttons still turn the cube.
import { Component, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Facelets } from '@shared/cube';
import { CubeThumb } from '../panels/help/CubeThumb';

/** True if this browser can create a WebGL context at all. Checked once. */
export const webglAvailable: boolean = (() => {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
})();

export function FlatCube({ facelets }: { facelets: Facelets }) {
  const { t } = useTranslation('shell');
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-4 text-center">
      <div className="flex items-center gap-4">
        <CubeThumb facelets={facelets} lit={null} view="top" size={140} label={t('no3d.top')} />
        <CubeThumb facelets={facelets} lit={null} view="bottom" size={140} label={t('no3d.bottom')} />
      </div>
      <p className="max-w-[34ch] text-[13px] leading-snug text-[var(--muted)]">{t('no3d.message')}</p>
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
