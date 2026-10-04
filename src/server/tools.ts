// MCP tool handlers, written as plain functions so they can be tested without MCP plumbing.
// Each handler returns text for the AI or throws ToolError with a message meant for the AI.
import { z } from 'zod';
import {
  type Face,
  type Facelets,
  type Goal,
  type GoalName,
  type PieceId,
  SOLVED,
  applyMoves,
  goalReached,
  parseMoves,
  validate,
} from '@shared/cube';
import {
  BUILTIN_PATTERNS,
  FaceletsSchema,
  GoalSchema,
  type Pattern,
  StageGoalSchema,
  PieceIdSchema,
  StageSchema,
  StepSchema,
  patternFits,
  verifyPattern,
} from '@shared/patterns';
import { solveBeginner } from '@shared/solver';
import type { Relay, Report } from './relay';

export class ToolError extends Error {}

/** The beginner's method as a chain of goals, in teaching order. */
export const GOAL_CHAIN: GoalName[] = [
  'daisy',
  'cross',
  'first-layer',
  'two-layers',
  'll-cross',
  'll-edges',
  'll-corners-position',
  'solved',
];

const GOAL_TEXT: Record<GoalName, string> = {
  daisy: 'daisy (four start-colour edges around the top centre, start colour facing up)',
  cross: 'first-layer cross (start-colour edges solved on the bottom)',
  'first-layer': 'first layer (cross + bottom corners)',
  'two-layers': 'second layer (middle edges)',
  'll-cross': 'last-layer cross (top cross showing the last-layer colour)',
  'll-edges': 'last-layer edges (top edges in their places)',
  'll-corners-position': 'last-layer corners in position (may still be twisted)',
  solved: 'whole cube solved (the last stage twists the last-layer corners)',
};

// ---------- input schemas (zod raw shapes, used by the MCP server too) ----------

const Moves = z.string().describe('Moves in standard notation, e.g. "R U R\' U\'".');
const Facelets54 = FaceletsSchema.describe(
  'Cube as 54 letters in URFDLB order (U1..U9, R1..R9, F1..F9, D1..D9, L1..L9, B1..B9). Each letter is the face whose colour that sticker has.',
);

export const inputs = {
  get_state: {},
  set_state: {
    facelets: Facelets54.optional(),
    scramble: Moves.optional().describe('Scramble moves applied to a solved cube. Use this OR facelets.'),
  },
  apply_moves: { moves: Moves },
  solve_beginner: {
    upTo: StageGoalSchema.optional().describe(
      'Stop when this goal is reached (default "solved"). One of daisy, cross, first-layer, two-layers, ll-cross, ll-edges, ll-corners-position, solved.',
    ),
    cross: z
      .enum(['daisy', 'direct'])
      .optional()
      .describe('How to make the first-layer cross. Default "daisy" (what beginners learn). Use "direct" only if asked.'),
    facelets: Facelets54.optional().describe('Solve this position instead of the page cube.'),
  },
  find_pattern: {
    stage: StageSchema.optional().describe('Only look at built-in patterns of this stage.'),
  },
  verify: {
    moves: Moves,
    goal: GoalSchema.describe(
      'A goal name (see solve_beginner), {"pieces": ["FR", ...]}, or {"state": "<54 facelets>"} for one exact picture.',
    ),
    facelets: Facelets54.optional().describe('Start from this position instead of the page cube.'),
  },
  publish_pattern: {
    pattern: z
      .object({
        name: z.string().min(1).describe('Short beginner-friendly name, e.g. "Insert the front-right edge".'),
        stage: StageSchema,
        description: z.string().optional(),
        setup: z.string().optional().describe('Moves from a solved cube to the start position.'),
        start: Facelets54.optional().describe('Start position. If neither setup nor start is given, the current page cube is used.'),
        goal: GoalSchema,
        focus: z.array(PieceIdSchema).describe('Pieces to keep visible in skeleton mode.'),
        steps: z
          .array(StepSchema)
          .min(1)
          .describe('Small steps: {title, moves, explain, focus?}. Explain in plain beginner words.'),
      })
      .describe('The pattern to show on the page. id, source and createdAt are filled in by the server.'),
  },
  set_focus: {
    pieces: z
      .array(PieceIdSchema)
      .describe('Pieces to keep solid in skeleton mode, e.g. ["FR", "DRF"]. Empty list = clear focus.'),
  },
} as const;

type Args<K extends keyof typeof inputs> = z.infer<z.ZodObject<(typeof inputs)[K]>>;

// ---------- helpers ----------

function noPage(link: string, pageUrl?: string): ToolError {
  const pair = pageUrl
    ? ` Ask the user to open ${pageUrl}/#link=${link} on the device where they want to see the cube — that pairs the page with this link — then try again.`
    : ' Ask the user to open the Cube Coach page and set the same link code under Settings → Connect your AI.';
  return new ToolError(`No page is connected for link ${link}.${pair}`);
}

function requirePage(relay: Relay, link: string, pageUrl?: string): void {
  if (relay.connectedPages(link) === 0) throw noPage(link, pageUrl);
}

function requireReport(relay: Relay, link: string, pageUrl?: string): Report {
  requirePage(relay, link, pageUrl);
  const r = relay.latest(link);
  if (!r) throw new ToolError(`The page for link ${link} is open but has not sent its cube yet — try again in a moment.`);
  return r;
}

function movesOf(alg: string): string[] {
  try {
    return parseMoves(alg);
  } catch (e) {
    throw new ToolError(`Cannot read the moves "${alg}": ${(e as Error).message}`);
  }
}

function requireValid(f: Facelets): void {
  const v = validate(f);
  if (!v.ok) throw new ToolError(`That is not a real cube position: ${v.message}`);
}

/** Highest goal of the chain already reached (or null), and the next one to work on. */
export function progress(f: Facelets): { reached: GoalName | null; next: GoalName | null } {
  for (let i = GOAL_CHAIN.length - 1; i >= 0; i--) {
    if (goalReached(f, GOAL_CHAIN[i]!)) {
      return { reached: GOAL_CHAIN[i]!, next: GOAL_CHAIN[i + 1] ?? null };
    }
  }
  return { reached: null, next: 'daisy' };
}

/** 2D net of the cube, one letter per sticker. */
export function asciiNet(f: Facelets): string {
  const face = (k: number) => f.slice(k * 9, k * 9 + 9);
  const [U, R, F, D, L, B] = [0, 1, 2, 3, 4, 5].map(face) as [string, string, string, string, string, string];
  const row = (s: string, r: number) => s.slice(r * 3, r * 3 + 3).split('').join(' ');
  const lines: string[] = [];
  for (let r = 0; r < 3; r++) lines.push(`        ${row(U, r)}`);
  for (let r = 0; r < 3; r++) lines.push(`${row(L, r)}   ${row(F, r)}   ${row(R, r)}   ${row(B, r)}`);
  for (let r = 0; r < 3; r++) lines.push(`        ${row(D, r)}`);
  return lines.join('\n');
}

const FACE_WORD: Record<Face, string> = {
  U: 'top',
  D: 'bottom',
  F: 'front',
  B: 'back',
  L: 'left',
  R: 'right',
};
const OPPOSITE: Record<Face, Face> = { U: 'D', D: 'U', F: 'B', B: 'F', L: 'R', R: 'L' };

function describeGoal(g: Goal): string {
  if (typeof g === 'string') return GOAL_TEXT[g];
  return 'state' in g ? `exactly the position ${g.state}` : `pieces ${g.pieces.join(', ')} solved`;
}

function stateText(r: Report, f: Facelets = r.facelets): string {
  const { reached, next } = progress(f);
  const legend = (['U', 'R', 'F', 'D', 'L', 'B'] as Face[])
    .map((k) => `  ${k} = ${r.colourNames[k]} (${FACE_WORD[k]} centre)`)
    .join('\n');
  return [
    `Facelets (URFDLB): ${f}`,
    '',
    'Net (letters = the colour of that face centre):',
    asciiNet(f),
    '',
    'Colours on this user\'s cube:',
    legend,
    `Start colour (first layer): ${r.colourNames[r.startFace]}. Last-layer colour: ${r.colourNames[OPPOSITE[r.startFace]]}.`,
    'In the beginner\'s method here the first layer is built on the bottom (D) and the last layer is the top (U).',
    '',
    `Done so far: ${reached ? describeGoal(reached) : 'nothing yet'}.`,
    `Next beginner stage: ${next ? `${next} — ${describeGoal(next)}` : 'none, the cube is solved'}.`,
    `Pattern loaded on the page: ${r.pattern ? `"${r.pattern.name}" (${r.pattern.id})` : 'none'}.`,
    `Page language: ${r.lang}. Answer the user in that language (en = English, de = German, sv = Swedish).`,
  ].join('\n');
}

// ---------- handlers ----------

export function createHandlers(relay: Relay, opts: { pageUrl?: string } = {}) {
  const current = (link: string) => requireReport(relay, link, opts.pageUrl);

  return {
    get_state(link: string, _args: Args<'get_state'> = {}): string {
      return stateText(current(link));
    },

    set_state(link: string, args: Args<'set_state'>): string {
      const r = current(link);
      let f: Facelets;
      if (args.facelets && args.scramble) throw new ToolError('Give either facelets or scramble, not both.');
      if (args.facelets) f = args.facelets;
      else if (args.scramble !== undefined) f = applyMoves(SOLVED, movesOf(args.scramble));
      else throw new ToolError('Give facelets (54 letters) or a scramble (moves from solved).');
      requireValid(f);
      const n = relay.push(link, { type: 'state', facelets: f });
      return `The cube on ${n} open page(s) is now set.\n\n${stateText(r, f)}`;
    },

    apply_moves(link: string, args: Args<'apply_moves'>): string {
      const r = current(link);
      const f = applyMoves(r.facelets, movesOf(args.moves));
      const n = relay.push(link, { type: 'state', facelets: f });
      return `Applied ${args.moves} on ${n} open page(s).\n\n${stateText(r, f)}`;
    },

    solve_beginner(link: string, args: Args<'solve_beginner'>): string {
      const f = args.facelets ?? current(link).facelets;
      requireValid(f);
      let stages;
      try {
        stages = solveBeginner(f, { upTo: args.upTo, cross: args.cross });
      } catch (e) {
        throw new ToolError(`The beginner solver could not solve this position: ${(e as Error).message}`);
      }
      const total = stages.reduce((n, s) => n + s.steps.reduce((m, st) => m + movesOf(st.moves).length, 0), 0);
      return [
        `Beginner's-method solution${args.upTo ? ` up to ${describeGoal(args.upTo)}` : ''}: ${total} moves in ${stages.length} stage(s).`,
        'Text may contain {start}/{last} = start colour / last-layer colour; replace them with the user\'s colour names.',
        '',
        JSON.stringify(stages, null, 2),
      ].join('\n');
    },

    find_pattern(link: string, args: Args<'find_pattern'>): string {
      const f = current(link).facelets;
      const matches: unknown[] = [];
      for (const p of BUILTIN_PATTERNS) {
        if (args.stage && p.stage !== args.stage) continue;
        const fit = patternFits(p, f);
        if (!fit.ok) continue;
        const pre = fit.preTurn ?? '';
        const post = fit.postTurn ?? '';
        matches.push({
          id: p.id,
          name: p.name,
          stage: p.stage,
          goal: p.goal,
          preTurn: pre || null,
          postTurn: post || null,
          focus: p.focus,
          steps: [
            ...(pre ? [{ title: 'Turn the top first', moves: pre, explain: 'Turn the top layer so the piece sits where the pattern expects it.' }] : []),
            ...p.steps,
            ...(post ? [{ title: 'Line up the top', moves: post, explain: 'Turn the top layer once more so its colours match the sides below.' }] : []),
          ],
        });
      }
      if (matches.length === 0) {
        return 'No built-in pattern solves a case from this exact position. Use solve_beginner instead.';
      }
      return [
        `${matches.length} built-in pattern(s) work from this position (preTurn = turn the top this way first).`,
        'Text may contain {start}/{last} = start colour / last-layer colour.',
        '',
        JSON.stringify(matches, null, 2),
      ].join('\n');
    },

    verify(link: string, args: Args<'verify'>): string {
      const f = args.facelets ?? current(link).facelets;
      requireValid(f);
      const end = applyMoves(f, movesOf(args.moves));
      const reached = goalReached(end, args.goal);
      const { reached: done } = progress(end);
      return [
        `Goal ${describeGoal(args.goal)}: ${reached ? 'REACHED' : 'NOT reached'}.`,
        `After the moves, done so far: ${done ? describeGoal(done) : 'nothing'}.`,
        `Resulting facelets: ${end}`,
        asciiNet(end),
      ].join('\n');
    },

    publish_pattern(link: string, args: Args<'publish_pattern'>): string {
      const input = args.pattern;
      const start = input.setup === undefined && input.start === undefined ? current(link).facelets : input.start;
      requirePage(relay, link, opts.pageUrl);
      const pattern: Pattern = {
        ...input,
        ...(start !== undefined ? { start } : {}),
        id: `ai/${Date.now()}`,
        source: 'ai',
        createdAt: new Date().toISOString(),
      };
      const v = verifyPattern(pattern);
      if (!v.ok) {
        throw new ToolError(
          `Pattern rejected: ${v.message} Use solve_beginner or find_pattern for the moves instead of writing them yourself, then publish again.`,
        );
      }
      const n = relay.push(link, { type: 'pattern', pattern });
      return `Pattern "${pattern.name}" verified and sent to ${n} open page(s); it is saved there under AI patterns (id ${pattern.id}).`;
    },

    set_focus(link: string, args: Args<'set_focus'>): string {
      requirePage(relay, link, opts.pageUrl);
      const pieces = args.pieces as PieceId[];
      const n = relay.push(link, { type: 'focus', pieces });
      return pieces.length
        ? `Skeleton focus set to ${pieces.join(', ')} on ${n} open page(s).`
        : `Focus cleared on ${n} open page(s).`;
    },
  };
}

export type Handlers = ReturnType<typeof createHandlers>;
