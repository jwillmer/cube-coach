// Contracts between the page shell/state (owned by the shell) and the panels.
import type { Face, Facelets, PieceId } from '@shared/cube';
import type { Pattern, Stage } from '@shared/patterns';
import type { FaceColours } from '../cube3d/types';

export interface ColourScheme {
  preset: 'standard' | 'japanese' | 'neon' | 'custom';
  colours: FaceColours;
  names: Record<Face, string>; // user-visible colour names, editable
  body: string;
  /** Face whose colour the first layer is built from. Always shown on the bottom (D). */
  startFace: Face;
}

export interface Settings {
  scheme: ColourScheme;
  speed: number; // 0.25 .. 3, 1 = normal
  linkCode: string; // relay link code, random per browser, editable
}

/** useSettings() — React context, persisted in localStorage. */
export interface SettingsApi {
  settings: Settings;
  update(patch: Partial<Settings>): void;
  updateScheme(patch: Partial<ColourScheme>): void;
  /** Replace {start}/{last} with the user's colour names (start face / its opposite). */
  resolveText(text: string): string;
}

export interface PlayerState {
  pattern: Pattern | null;
  /** Number of pattern moves already applied (0..total). */
  index: number;
  total: number;
  /** Step containing the next move (or last step when finished). */
  stepIndex: number;
  /** For each step, the move index at which it starts. */
  stepStarts: number[];
  playing: boolean;
}

/** useCube() — React context: the one cube on the page, its history and the player. */
export interface CubeApi {
  facelets: Facelets;
  busy: boolean; // an animation is running
  /** Free turning (swipe, move bar, keyboard). Animated, recorded in undo history.
   *  If a pattern is loaded and the move differs from the player's next move, the player is
   *  detached (pattern stays selected, player shows "you left the solution — restart step"). */
  turn(move: string): Promise<void>;
  turns(moves: string[] | string): Promise<void>;
  setFacelets(f: Facelets): void; // instant, clears history
  undo(): Promise<void>;
  redo(): Promise<void>;
  canUndo: boolean;
  canRedo: boolean;
  // view
  skeleton: boolean;
  setSkeleton(on: boolean): void;
  focus: PieceId[]; // effective focus (step focus > pattern focus > user pins)
  pinned: PieceId[];
  togglePin(p: PieceId): void;
  highlightMove: string | null;
  setHighlightMove(m: string | null): void;
  // player
  player: PlayerState;
  loadPattern(p: Pattern): void; // jumps to the pattern start, index 0
  clearPattern(): void;
  moveForward(): Promise<void>;
  moveBack(): Promise<void>;
  stepForward(): Promise<void>; // to the start of the next step
  stepBack(): Promise<void>; // to the start of the current step, or previous if already there
  goTo(index: number): Promise<void>; // animated if close, instant if far
  play(): void;
  pause(): void;
}

/** usePatterns() — AI and own patterns, persisted in localStorage. */
export interface PatternsApi {
  ai: Pattern[];
  mine: Pattern[];
  save(p: Pattern): void; // by p.source, replaces same id
  remove(id: string): void;
  exportJson(): string;
  importJson(json: string): { added: number; errors: string[] };
}

/** useProgress() — Learn mode progress, persisted in localStorage. */
export interface ProgressApi {
  done: Partial<Record<Stage, boolean>>;
  setDone(stage: Stage, done: boolean): void;
}
