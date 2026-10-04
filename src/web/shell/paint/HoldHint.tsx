// Small drawing of how to hold / turn the real cube for one painting step: the cube in the grip
// you have now, plus an arrow for the whole-cube turn to make. Drawn for this app.
import type { Face } from '@shared/cube';
import type { FaceColours } from '../../cube3d/types';

export type HintMove = 'none' | 'left' | 'towards' | 'away2';

interface Props {
  grip: { front: Face; top: Face; right: Face };
  move: HintMove;
  colours: FaceColours;
  body: string;
  /** Colour of the start face, drawn as a "this side down" mark in the first step. */
  bottom: string;
}

// Oblique cube: front square 60×60, depth offset (20, -16).
const FX = 26;
const FY = 40;
const S = 60;
const DX = 20;
const DY = -16;
const pt = (x: number, y: number) => `${x.toFixed(1)},${y.toFixed(1)}`;

function grid(corner: [number, number], u: [number, number], v: [number, number], fill: string, body: string, outline?: boolean) {
  const cells = [];
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) {
      const p = (a: number, b: number) =>
        pt(corner[0] + u[0] * (c + a) / 3 + v[0] * (r + b) / 3, corner[1] + u[1] * (c + a) / 3 + v[1] * (r + b) / 3);
      cells.push(<polygon key={`${r}${c}`} points={`${p(0, 0)} ${p(1, 0)} ${p(1, 1)} ${p(0, 1)}`} fill={fill} stroke={body} strokeWidth={2.2} strokeLinejoin="round" />);
    }
  const q = (a: number, b: number) => pt(corner[0] + u[0] * a + v[0] * b, corner[1] + u[1] * a + v[1] * b);
  return (
    <g>
      {cells}
      {outline && (
        <polygon
          points={`${q(0, 0)} ${q(1, 0)} ${q(1, 1)} ${q(0, 1)}`}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={3}
          strokeLinejoin="round"
          strokeDasharray="5 3"
        />
      )}
    </g>
  );
}

function Arrow({ d, head }: { d: string; head: string }) {
  return (
    <g fill="none" stroke="var(--accent)" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
      <path d={head} />
    </g>
  );
}

export default function HoldHint({ grip, move, colours, body, bottom }: Props) {
  return (
    <svg viewBox="0 0 132 116" className="h-[84px] w-[96px] shrink-0" aria-hidden="true">
      {/* top, right, front */}
      {grid([FX + DX, FY + DY], [S, 0], [-DX, -DY], colours[grip.top], body, move === 'towards')}
      {grid([FX + S, FY], [DX, DY], [0, S], colours[grip.right], body, move === 'left')}
      {grid([FX, FY], [S, 0], [0, S], colours[grip.front], body)}

      {move === 'none' && (
        // The start colour goes down: a slab of it under the cube.
        <rect x={FX - 4} y={FY + S + 6} width={S + 8} height={8} rx={4} fill={bottom} stroke={body} strokeWidth={1.5} />
      )}
      {move === 'left' && (
        // Around the top: from the right side, over the front, to the left.
        <Arrow d="M118 22 C 108 6, 30 2, 12 30" head="M10 18 L12 30 L23 26" />
      )}
      {move === 'towards' && (
        // Top tips forward and down towards you (left edge, down the front).
        <Arrow d="M30 14 C 4 22, 2 60, 12 88" head="M4 79 L12 88 L19 78" />
      )}
      {move === 'away2' && (
        <g>
          <Arrow d="M12 92 C 0 60, 4 20, 36 12" head="M25 6 L36 12 L27 20" />
          <text x={118} y={110} textAnchor="end" fontSize={15} fontWeight={700} fill="var(--accent)">
            2×
          </text>
        </g>
      )}
    </svg>
  );
}
