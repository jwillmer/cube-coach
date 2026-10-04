// Pattern format shared by the page, the beginner solver and the MCP server.
// Text fields may contain the placeholders {start} / {last} (start-colour / last-layer colour
// name); the UI resolves them, nothing here does.
import { z } from 'zod';
import {
  type Facelets,
  GOAL_NAMES,
  PIECES,
  SOLVED,
  applyMoves,
  goalReached,
  parseMoves,
  validate,
} from '../cube';

export const STAGES = [
  'cross',
  'corners',
  'middle',
  'll-cross',
  'll-edges',
  'll-corners-position',
  'll-corners-twist',
  'next',
  'fun',
] as const;

export const StageSchema = z.enum(STAGES);
export const PieceIdSchema = z.enum(PIECES);
export const FaceletsSchema = z
  .string()
  .regex(/^[URFDLB]{54}$/, 'A cube is 54 letters, each one of U R F D L B.');

/** Goals a solver can stop at: a stage name or a set of solved pieces. */
export const StageGoalSchema = z.union([
  z.enum(GOAL_NAMES),
  z.object({ pieces: z.array(PieceIdSchema).min(1) }),
]);

/** Any pattern goal: a stage goal, or `{ state }` = this exact picture (pretty patterns). */
export const GoalSchema = z.union([StageGoalSchema, z.object({ state: FaceletsSchema })]);

export const StepSchema = z.object({
  title: z.string().min(1),
  moves: z.string(),
  explain: z.string(),
  focus: z.array(PieceIdSchema).optional(),
});

export const PatternSchema = z
  .object({
    id: z.string().min(1),
    source: z.enum(['builtin', 'ai', 'mine']),
    stage: StageSchema,
    name: z.string().min(1),
    description: z.string().optional(),
    setup: z.string().optional(),
    start: FaceletsSchema.optional(),
    goal: GoalSchema,
    focus: z.array(PieceIdSchema),
    steps: z.array(StepSchema).min(1),
    createdAt: z.string().optional(),
  })
  .refine((p) => p.setup !== undefined || p.start !== undefined, {
    message: 'A pattern needs either a setup (moves from solved) or a start position.',
    path: ['setup'],
  });

export type Stage = z.infer<typeof StageSchema>;
export type Step = z.infer<typeof StepSchema>;
export type Pattern = z.infer<typeof PatternSchema>;

/** Start position: `start` if given, otherwise `setup` applied to a solved cube. */
export function patternStart(p: Pattern): Facelets {
  if (p.start !== undefined) return p.start;
  if (p.setup !== undefined) return applyMoves(SOLVED, p.setup);
  throw new Error(`Pattern "${p.name}" has neither a setup nor a start position.`);
}

/** All moves of the pattern's steps, in order. Throws if a step's moves cannot be read. */
export function patternMoves(p: Pattern): string[] {
  return p.steps.flatMap((s) => parseMoves(s.moves));
}

/** A pattern is verified if its start is a real cube and playing every step reaches its goal. */
export function verifyPattern(p: Pattern): { ok: true } | { ok: false; message: string } {
  const parsed = PatternSchema.safeParse(p);
  if (!parsed.success) {
    return { ok: false, message: `The pattern is not in the right format: ${parsed.error.issues[0]?.message}` };
  }
  let start: Facelets;
  try {
    start = patternStart(p);
  } catch (e) {
    return { ok: false, message: `The setup moves cannot be read: ${(e as Error).message}` };
  }
  const v = validate(start);
  if (!v.ok) return { ok: false, message: `The start position is not a real cube: ${v.message}` };

  let cube = start;
  for (const [i, step] of p.steps.entries()) {
    try {
      cube = applyMoves(cube, parseMoves(step.moves));
    } catch (e) {
      return { ok: false, message: `Step ${i + 1} ("${step.title}"): ${(e as Error).message}` };
    }
  }
  if (!goalReached(cube, p.goal)) {
    const goal =
      typeof p.goal === 'string'
        ? p.goal
        : 'state' in p.goal
          ? 'the exact pattern picture'
          : `pieces ${p.goal.pieces.join(' ')} solved`;
    return { ok: false, message: `Playing all steps does not reach the goal (${goal}).` };
  }
  return { ok: true };
}
