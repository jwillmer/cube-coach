// A small flat picture of a cube (pure SVG, no WebGL): three faces seen at an angle, focus
// pieces in the user's colours and every other piece greyed, so a card shows "which case" at a
// glance. Seen from above (top, front, right) or from below (bottom, front, right).
import { memo, useMemo } from 'react';
import { type Face, type Facelets, type PieceId, STICKERS, locatePiece, pieceStickers } from '@shared/cube';
import { type Pattern, patternStart } from '@shared/patterns';
import { useSettings } from '../../state/settings';

type V3 = [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(...a);
  return [a[0] / l, a[1] / l, a[2] / l];
};

export type ThumbView = 'top' | 'bottom';

interface Poly {
  index: number;
  points: string;
}

/** Screen polygons of the visible stickers for a view, computed once per view. */
function buildPolys(view: ThumbView): Poly[] {
  const eye = norm(view === 'top' ? [1, 1.15, 1.35] : [1, -1.15, 1.35]);
  const right = norm(cross([0, 1, 0], eye));
  const up = norm(cross(eye, right));
  const S = 0.46; // half a sticker (the gap between stickers shows the body colour)
  const out: Poly[] = [];
  STICKERS.forEach((s, index) => {
    const n = s.normal as unknown as V3;
    if (dot(n, eye) <= 0.01) return;
    // Two axes in the sticker's plane.
    const a: V3 = n[0] !== 0 ? [0, 1, 0] : [1, 0, 0];
    const b = cross(n, a);
    // Sticker centre on the cube's surface (cubies are 1 wide, centred on -1 | 0 | 1).
    const c: V3 = [s.pos[0] + n[0] * 0.5, s.pos[1] + n[1] * 0.5, s.pos[2] + n[2] * 0.5];
    const corners: V3[] = [
      [c[0] + (a[0] + b[0]) * S, c[1] + (a[1] + b[1]) * S, c[2] + (a[2] + b[2]) * S],
      [c[0] + (a[0] - b[0]) * S, c[1] + (a[1] - b[1]) * S, c[2] + (a[2] - b[2]) * S],
      [c[0] - (a[0] + b[0]) * S, c[1] - (a[1] + b[1]) * S, c[2] - (a[2] + b[2]) * S],
      [c[0] - (a[0] - b[0]) * S, c[1] - (a[1] - b[1]) * S, c[2] - (a[2] - b[2]) * S],
    ];
    const points = corners.map((p) => `${dot(p, right).toFixed(3)},${(-dot(p, up)).toFixed(3)}`).join(' ');
    out.push({ index, points });
  });
  return out;
}

const POLYS: Record<ThumbView, Poly[]> = { top: buildPolys('top'), bottom: buildPolys('bottom') };

/** Body outline (the hexagon around the visible faces). */
function outline(view: ThumbView): string {
  const polys = POLYS[view];
  const pts = polys.flatMap((p) => p.points.split(' ').map((xy) => xy.split(',').map(Number) as [number, number]));
  // Convex hull (gift wrapping is plenty for ~100 points).
  const hull: [number, number][] = [];
  const start = pts.reduce((m, p) => (p[0] < m[0] ? p : m), pts[0]!);
  let cur = start;
  for (let guard = 0; guard < 400; guard++) {
    hull.push(cur);
    let next = pts[0]!;
    for (const p of pts) {
      if (next === cur) {
        next = p;
        continue;
      }
      const cr = (next[0] - cur[0]) * (p[1] - cur[1]) - (next[1] - cur[1]) * (p[0] - cur[0]);
      if (cr < 0) next = p;
    }
    cur = next;
    if (cur === start) break;
  }
  return hull.map((p) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`).join(' ');
}

const OUTLINE: Record<ThumbView, string> = { top: outline('top'), bottom: outline('bottom') };
/** Pieces that don't matter for the picture. */
const GREY = '#a3a8b4';
const CENTRES = new Set([4, 13, 22, 31, 40, 49]);

/** Facelet indices where the given pieces currently are on `f`. Pieces not found are skipped. */
export function focusFacelets(f: Facelets, focus: PieceId[]): Set<number> {
  const out = new Set<number>();
  for (const id of focus) {
    try {
      for (const i of pieceStickers(locatePiece(f, id).position)) out.add(i);
    } catch {
      /* painted cube without that piece */
    }
  }
  return out;
}

export const CubeThumb = memo(function CubeThumb({
  facelets,
  lit,
  view = 'top',
  size = 56,
  className,
  label,
}: {
  facelets: Facelets;
  /** Facelets drawn in colour; null = all of them. Centres are always coloured (they name the sides). */
  lit: Set<number> | null;
  view?: ThumbView;
  size?: number;
  className?: string;
  label?: string;
}) {
  const { settings } = useSettings();
  const { colours, body } = settings.scheme;
  const polys = POLYS[view];
  return (
    <svg
      viewBox="-2.75 -2.75 5.5 5.5"
      width={size}
      height={size}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={className}
    >
      <polygon points={OUTLINE[view]} fill={body} stroke={body} strokeWidth={0.22} strokeLinejoin="round" />
      {polys.map((p) => {
        const on = lit === null || lit.has(p.index) || CENTRES.has(p.index);
        const face = facelets[p.index] as Face;
        return (
          <polygon
            key={p.index}
            points={p.points}
            fill={on ? colours[face] : GREY}
            strokeLinejoin="round"
          />
        );
      })}
    </svg>
  );
});

/** Thumbnail of a pattern's start position with its focus pieces lit. */
export function PatternThumb({ pattern, size = 56, className }: { pattern: Pattern; size?: number; className?: string }) {
  const data = useMemo(() => {
    try {
      const f = patternStart(pattern);
      return { f, lit: pattern.focus.length ? focusFacelets(f, pattern.focus) : null };
    } catch {
      return null;
    }
  }, [pattern]);
  if (!data) return <span aria-hidden style={{ width: size, height: size }} className={className} />;
  return <CubeThumb facelets={data.f} lit={data.lit} size={size} className={className} />;
}
