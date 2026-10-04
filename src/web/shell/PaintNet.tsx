// Flat cube net (cross layout) for painting stickers. Written for this app; the layout follows
// the usual Kociemba net that the facelet string uses (U on top; L F R B in a row; D below).
import { useTranslation } from 'react-i18next';
import { CENTER_INDEX, FACES, type Face } from '@shared/cube';
import type { FaceColours } from '../cube3d/types';

/** Face position in the net, in face units (column, row). */
const NET_POS: Record<Face, [number, number]> = {
  U: [1, 0],
  L: [0, 1],
  F: [1, 1],
  R: [2, 1],
  B: [3, 1],
  D: [1, 2],
};
const FACE_OFFSET: Record<Face, number> = { U: 0, R: 9, F: 18, D: 27, L: 36, B: 45 };
const CENTRES = new Set<number>(Object.values(CENTER_INDEX));

export type PaintedCube = (Face | null)[];

interface Props {
  stickers: PaintedCube;
  colours: FaceColours;
  body: string;
  onPaint?: (index: number) => void;
}

export default function PaintNet({ stickers, colours, body, onPaint }: Props) {
  const { t } = useTranslation('shell');
  // On touch screens every sticker gets at least a 44px target: the net is then wider than a
  // phone and scrolls sideways.
  return (
    <div className="scroll-x -mx-1 overflow-x-auto overscroll-x-contain px-1 py-0.5">
    <div
      className="grid aspect-[4/3] w-full max-w-[460px] touch-manipulation select-none gap-[3px] pointer-coarse:w-[561px] pointer-coarse:max-w-none"
      style={{ gridTemplateColumns: 'repeat(12, minmax(0, 1fr))', gridTemplateRows: 'repeat(9, minmax(0, 1fr))' }}
    >
      {FACES.map((face) => {
        const [fc, fr] = NET_POS[face];
        return Array.from({ length: 9 }, (_, k) => {
          const i = FACE_OFFSET[face] + k;
          const value = stickers[i] ?? null;
          const centre = CENTRES.has(i);
          return (
            <button
              key={i}
              type="button"
              disabled={centre || !onPaint}
              aria-label={t('setup.sticker', { face: t(`faces.${face}`), n: k + 1 })}
              onClick={() => onPaint?.(i)}
              className={`rounded-[22%] transition-transform enabled:active:scale-90 ${
                value ? '' : 'border-2 border-dashed border-[var(--border)]'
              } ${centre ? 'ring-2 ring-inset ring-black/20' : ''}`}
              style={{
                gridColumn: fc * 3 + (k % 3) + 1,
                gridRow: fr * 3 + Math.floor(k / 3) + 1,
                background: value ? colours[value] : 'transparent',
                boxShadow: value ? `0 0 0 2px ${body}` : undefined,
              }}
            />
          );
        });
      })}
    </div>
    </div>
  );
}
