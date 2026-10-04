// Contract for the beginner's-method solver. It teaches only the fixed algorithm set
// (PLAN.md "The algorithm set we teach"); first layer = D face, last layer = U face.
import type { Facelets, Goal } from '../cube';
import type { Stage, Step } from '../patterns/schema';

export interface SolveOptions {
  /** Stop once this goal is reached (default 'solved'). */
  upTo?: Goal;
  /** How to make the first-layer cross (default 'daisy'). */
  cross?: 'daisy' | 'direct';
}

export interface StageSolution {
  stage: Stage;
  /** Already-reached stages are omitted. Each step: short title, moves, plain explanation
   *  (English, may contain {start}/{last}), and the pieces it is about. */
  steps: Step[];
}

/** export function solveBeginner(f: Facelets, opts?: SolveOptions): StageSolution[]
 *  Throws if `f` is not a valid cube. The concatenated moves always reach `upTo`. */
export type SolveBeginner = (f: Facelets, opts?: SolveOptions) => StageSolution[];
