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
  /** Disable swipe-to-turn (e.g. while the player animates). Orbit/zoom still work unless locked. */
  interactive?: boolean;
  /** Locked view: no orbit/zoom at all; only layer turns. */
  lockView?: boolean;
  /** Current preset (camera animates to it when it changes). Orbiting leaves the preset. */
  viewPreset?: ViewPreset;
  /**
   * Called when the view stops matching a preset (the user orbited: null) or reaches one
   * through the view itself (double-tap reset: 'front-right'). Lets the parent keep its state in sync.
   */
  onViewPresetChange?: (preset: ViewPreset | null) => void;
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
  /** Reset the camera to the default view, 'front-right' (double-tap/double-click does the same). */
  resetView(): void;
  /** Animate the camera (~350 ms) to a preset view at the zoom-to-fit distance. */
  setView(preset: ViewPreset): void;
}

// --- v0.2: interaction rework -----------------------------------------------------------------
/** Camera presets so a phone can be held next to a real cube. */
export type ViewPreset = 'front-right' | 'front-left' | 'below';

/** @deprecated v0.2 fields now live on CubeViewProps; kept as an alias for older imports. */
export type CubeViewPropsV2 = CubeViewProps;
