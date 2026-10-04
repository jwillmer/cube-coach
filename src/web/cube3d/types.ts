// Contract between the 3D cube view and the rest of the page.
// The view renders cube state; it never owns cube logic (see docs/adr/0001).
import type { Facelets, Face, PieceId } from '@shared/cube';

export type FaceColours = Record<Face, string>; // CSS colours, keyed by the face's solved colour

export interface CubeViewProps {
  facelets: Facelets;
  colours: FaceColours;
  body: string; // plastic colour, e.g. '#111'
  /** Skeleton mode: every piece except `focus` is drawn see-through. */
  skeleton: boolean;
  focus: PieceId[];
  /** Legend hover: highlight the layer(s) this move turns and show its direction. null = none. */
  highlightMove: string | null;
  /** Called when the user swipes a sticker. The parent decides whether to apply it. */
  onSwipeMove?: (move: string) => void;
  /** Disable swipe-to-turn (e.g. while the player animates). Orbit/zoom always work. */
  interactive?: boolean;
  className?: string;
}

/** Imperative handle (React ref) for animations. */
export interface CubeViewHandle {
  /**
   * Animate one move starting from the current `facelets` prop. Resolves when the turn has
   * finished visually. The parent then sets `facelets` to the post-move state; the view
   * re-syncs sticker colours from that and resets layer rotations.
   */
  animateMove(move: string, durationMs: number): Promise<void>;
  /** Reset the camera to the default view (double-tap/double-click does the same). */
  resetView(): void;
}
