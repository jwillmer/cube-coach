// Following the learner's own turns along a loaded pattern.
import type { Facelets } from '@shared/cube';

/**
 * Player index after a free turn left the cube showing `next`: the solution position closest to
 * `from` that shows exactly this cube — so U2 for "U U", or a detour back onto the path, keeps
 * the player following. No match: `from` (the player is then detached).
 */
export function trackIndex(states: readonly Facelets[], from: number, next: Facelets): number {
  for (let d = 0; d < states.length; d++) {
    if (states[from + d] === next) return from + d;
    if (d > 0 && from - d >= 0 && states[from - d] === next) return from - d;
  }
  return from;
}
