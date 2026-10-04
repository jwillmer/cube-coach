// "Try it yourself": where the learner is within a step, judged only by the cube itself — never
// by which buttons were pressed. Any sequence that reaches the end of the step counts.
import { type Facelets, type Goal, goalReached } from '@shared/cube';

export interface TryInput {
  /** All moves of the pattern, and states[i] = the cube after the first i moves. */
  moves: readonly string[];
  states: readonly Facelets[];
  /** The step being tried: moves[start..end). */
  start: number;
  end: number;
  /** The cube as it is now. */
  facelets: Facelets;
  /** The pattern's goal; reaching it during the last step counts as success too. */
  goal?: Goal;
  lastStep?: boolean;
}

export interface TryStatus {
  /** The step is done: the cube shows the end of the step (or the pattern's goal, last step). */
  solved: boolean;
  /** Solved and the cube is exactly the step's end picture (the player can follow along). */
  exact: boolean;
  /** Position on the solution inside this step (start..end), or null when off the path. */
  at: number | null;
  /** The move that continues the solution from here; null when off the path or solved. */
  nextMove: string | null;
}

export function tryStatus({ moves, states, start, end, facelets, goal, lastStep }: TryInput): TryStatus {
  const exact = states[end] === facelets;
  let at: number | null = null;
  for (let j = end; j >= start; j--) {
    if (states[j] === facelets) {
      at = j;
      break;
    }
  }
  let solved = exact;
  if (!solved && lastStep && goal) {
    try {
      solved = goalReached(facelets, goal);
    } catch {
      solved = false;
    }
  }
  const nextMove = !solved && at !== null && at < end ? moves[at] ?? null : null;
  return { solved, exact, at, nextMove };
}
