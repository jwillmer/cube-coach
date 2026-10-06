// MCP tool handlers, written as plain functions so they can be tested without MCP plumbing.
// Each handler returns text for the AI or throws ToolError with a message meant for the AI.
import { z } from 'zod';
import {
  FACES,
  type Face,
  type Facelets,
  type Goal,
  type GoalName,
  PIECES,
  type PieceId,
  SOLVED,
  pieceSolved,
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
  type Stage,
  StepSchema,
  patternFits,
  verifyPattern,
} from '@shared/patterns';
import { solveBeginner } from '@shared/solver';
import { contentLanguage, registerContentLanguage, setContentLanguage, stageContent } from '@shared/content/content';
import de from '@shared/content/de.json';
import sv from '@shared/content/sv.json';
import { CubeInputError, FACE_WORD, HOLDING_TEXT, OPPOSITE, coloursFor, namedNet, parseCubeGrids } from './cubeInput';
import { solveLooseFaces } from './cubeSearch';
import type { PushResult, Relay, RelayMessage, Report } from './relay';
import type { ChatView, ChatViewStep } from '@shared/chatView';

// Teaching texts of the page languages, for patterns built here in the user's language.
registerContentLanguage('de', de);
registerContentLanguage('sv', sv);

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

const FaceKey = z.enum(['U', 'R', 'F', 'D', 'L', 'B']);
const HEX_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const Hex = z.string().max(16).describe('CSS hex colour, "#rgb" or "#rrggbb", e.g. "#39e75f".');

const Moves = z.string().describe('Moves in standard notation, e.g. "R U R\' U\'".');
const Facelets54 = FaceletsSchema.describe(
  'Cube as 54 letters in URFDLB order (U1..U9, R1..R9, F1..F9, D1..D9, L1..L9, B1..B9). Each letter is the face whose colour that sticker has.',
);

const Grid = z.array(z.array(z.string().max(40)).max(3)).max(3).describe('3 rows top-to-bottom, each 3 colour names left-to-right.');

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
  set_colours: {
    preset: z
      .enum(['standard', 'japanese', 'neon'])
      .optional()
      .describe(
        'Start from a built-in scheme (applied first, then the other fields). standard = white bottom, yellow top, green front, blue back, orange right, red left. japanese = white bottom, blue top, green front, yellow back, red right, orange left. neon = black body; green bottom, purple top, orange front, pink back, yellow right, blue left.',
      ),
    colours: z
      .partialRecord(FaceKey, Hex)
      .optional()
      .describe('Sticker colour per face, e.g. {"D": "#39e75f", "U": "#a259ff"}. Faces you leave out keep their colour.'),
    names: z
      .partialRecord(FaceKey, z.string().max(40))
      .optional()
      .describe("Colour name per face in the user's language (max 20 characters), e.g. {\"D\": \"green\"}. The page and your explanations use these names."),
    body: Hex.optional().describe('Colour of the cube body (the plastic between the stickers), e.g. "#111" for a black cube.'),
    startFace: FaceKey.optional().describe(
      'Make the colour on this face the start colour: the page turns the whole scheme so it ends up on the bottom (D). Default: keep D.',
    ),
  },
  set_cube: {
    faces: z
      .object({ U: Grid, R: Grid, F: Grid, D: Grid, L: Grid, B: Grid })
      .describe(
        `The user's real cube: per face 3 rows × 3 colour NAMES exactly as they appear on the cube (e.g. "green", "purple"), e.g. {"U": [["purple","green","purple"],["pink","purple","orange"],["purple","purple","yellow"]], "R": [...], ...}. ${HOLDING_TEXT}`,
      ),
    colours: z
      .record(z.string(), Hex)
      .optional()
      .describe('Optional: hex colour per colour name, sampled from the photo, e.g. {"green": "#39e75f", "purple": "#a259ff"}. Without it common names (also neon, purple, pink, lime, cyan …) get a sensible default.'),
    body: Hex.optional().describe('Optional: colour of the cube body, e.g. "#111" for a black cube. A neon cube gets a black body by default.'),
    holding: z.string().max(500).optional().describe('Optional free text on how the user holds the cube (ignored; for your own notes).'),
  },
  show_moves: {
    title: z.string().min(1).max(80).describe('Short name shown on the page, e.g. "Green–pink–yellow corner into place".'),
    moves: Moves.optional().describe('The moves, from the cube as the page shows it now. Or give steps instead.'),
    explain: z.string().max(500).optional().describe('One or two plain sentences: what the moves do (with moves).'),
    steps: z
      .array(StepSchema)
      .max(30)
      .optional()
      .describe('Instead of moves: small steps {title, moves, explain} the user can click through one by one.'),
    goal: GoalSchema.optional().describe(
      'Optional: what the moves must achieve, e.g. {"pieces": ["DFL"]} or "first-layer". Checked before anything is shown.',
    ),
    focus: z.array(PieceIdSchema).optional().describe('Pieces to highlight. Default: the pieces the moves bring home.'),
    keepAnyway: z.boolean().optional().describe('Show the moves even though they undo a finished stage (only if that is intended).'),
  },
  set_cube_from_photo: {
    faces: z
      .array(z.array(z.array(z.string().max(40)).max(3)).max(3))
      .max(6)
      .describe(
        'Exactly six faces, in any order: per face 3 rows × 3 colour NAMES as you see that face in the photo, looking straight at it (do not mirror). The rotation does not matter — any side of the face may be on top. Use "?" for stickers you cannot see or are unsure about (centres are required). E.g. [[["green","green","?"],["red","green","purple"],["green","yellow","green"]], …five more].',
      ),
    bottom: z
      .string()
      .max(40)
      .optional()
      .describe("Colour to put at the bottom = the start colour of the first layer. Default: the page's start colour (if the cube has it), else white, else the first face's centre."),
    front: z.string().max(40).optional().describe('Optional: colour of the face the user holds towards themselves.'),
    colours: z
      .record(z.string(), Hex)
      .optional()
      .describe('Optional: hex colour per colour name, sampled from the photo, e.g. {"green": "#39e75f"}.'),
    body: Hex.optional().describe('Optional: colour of the cube body, e.g. "#111" for a black cube.'),
  },
  teach_solution: {
    upTo: StageGoalSchema.optional().describe(
      'Stop when this goal is reached (default "solved"). One of daisy, cross, first-layer, two-layers, ll-cross, ll-edges, ll-corners-position, solved.',
    ),
    from: z.literal('page').optional().describe('Which cube to solve: "page" = the user\'s My cube (default, the only option).'),
  },
  set_focus: {
    pieces: z
      .array(PieceIdSchema)
      .describe('Pieces to keep solid in skeleton mode, e.g. ["FR", "DRF"]. Empty list = clear focus.'),
  },
} as const;

type Args<K extends keyof typeof inputs> = z.infer<z.ZodObject<(typeof inputs)[K]>>;

// ---------- helpers ----------

/** The pattern stage that teaches reaching a goal. */
const STAGE_OF_GOAL: Record<GoalName, Stage> = {
  daisy: 'cross',
  cross: 'cross',
  'first-layer': 'corners',
  'two-layers': 'middle',
  'll-cross': 'll-cross',
  'll-edges': 'll-edges',
  'll-corners-position': 'll-corners-position',
  solved: 'll-corners-twist',
};

function noPage(link: string, pageUrl?: string): ToolError {
  const pair = pageUrl
    ? ` Ask the user to open ${pageUrl}/#link=${link} on the device where they want to see the cube — that pairs the page with this link — then try again.`
    : ' Ask the user to open the Cube Coach page and set the same link code under Settings → Connect your AI.';
  return new ToolError(`No page is connected for link ${link}.${pair}`);
}

/** Text for a push that was queued because the page is in the background. */
export const QUEUED_TEXT =
  'Sent. The Cube Coach page is in the background — it will show this as soon as the user switches back to it.';

function ago(ms: number): string {
  const min = Math.round(ms / 60_000);
  return min < 1 ? 'less than a minute ago' : `${min} min ago`;
}

export function backgroundNote(ms: number): string {
  return `(The page is in the background right now; this is the cube as it was ${ago(ms)}.)`;
}

interface Current {
  report: Report;
  /** One line for the AI when no page is connected right now, else ''. */
  note: string;
}

/**
 * The cube to work on: the latest report. A page that is in the background (its connection
 * dropped, recently) still counts; only a link that never had a page, or expired, is an error.
 */
function requireReport(relay: Relay, link: string, pageUrl?: string): Current {
  const r = relay.latest(link);
  const pages = relay.connectedPages(link);
  if (!r) {
    if (pages === 0) throw noPage(link, pageUrl);
    throw new ToolError(`The page for link ${link} is open but has not sent its cube yet — try again in a moment.`);
  }
  return { report: r, note: pages === 0 ? backgroundNote(relay.backgroundFor(link)) : '' };
}

/** A page is open, or was recently (so a message can wait for it). */
function requirePage(relay: Relay, link: string, pageUrl?: string): void {
  if (relay.connectedPages(link) === 0 && !relay.latest(link)) throw noPage(link, pageUrl);
}

const withNote = (note: string, text: string) => (note ? `${note}\n\n${text}` : text);

/** "sent to N open page(s)" or the background text. */
function delivered(res: PushResult, now: (n: number) => string): string {
  return res.queued ? QUEUED_TEXT : now(res.pages);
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

function normHex(h: string): string {
  const v = h.toLowerCase();
  return v.length === 4 ? `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}` : v;
}

/** Run `fn` with the teaching texts in `lang` (de/sv; anything else English), then switch back. */
function inLanguage<T>(lang: string, fn: () => T): T {
  const prev = contentLanguage();
  setContentLanguage(lang);
  try {
    return fn();
  } finally {
    setContentLanguage(prev);
  }
}

interface TeachWords {
  full: string;
  upTo: (what: string) => string;
  description: (moves: number, stages: number) => string;
  daisy: string;
  firstLayer: string;
  twoLayers: string;
}

/** Pattern name/description of teach_solution per page language. */
const TEACH_WORDS: Record<string, TeachWords> = {
  en: {
    full: 'Your cube — beginner solution',
    upTo: (w) => `Your cube — up to: ${w}`,
    description: (m, n) => `The beginner's-method solution of your own cube: ${m} moves in ${n} stage(s). Step through it and turn your cube along.`,
    daisy: 'daisy',
    firstLayer: 'first layer',
    twoLayers: 'second layer',
  },
  de: {
    full: 'Dein Würfel — Anfängerlösung',
    upTo: (w) => `Dein Würfel — bis: ${w}`,
    description: (m, n) => `Die Anfängerlösung für deinen eigenen Würfel: ${m} Züge in ${n} Etappe(n). Geh sie Schritt für Schritt durch und dreh deinen Würfel mit.`,
    daisy: 'Gänseblümchen',
    firstLayer: 'erste Ebene',
    twoLayers: 'zweite Ebene',
  },
  sv: {
    full: 'Din kub — nybörjarlösning',
    upTo: (w) => `Din kub — fram till: ${w}`,
    description: (m, n) => `Nybörjarlösningen för din egen kub: ${m} drag i ${n} steg. Gå igenom den steg för steg och vrid din kub samtidigt.`,
    daisy: 'prästkragen',
    firstLayer: 'första lagret',
    twoLayers: 'andra lagret',
  },
};

/** Short name of a goal for a pattern title (stage titles keep their {start}/{last}). */
function goalLabel(goal: GoalName, titles: Map<Stage, string>, w: TeachWords): string {
  switch (goal) {
    case 'daisy':
      return w.daisy;
    case 'first-layer':
      return w.firstLayer;
    case 'two-layers':
      return w.twoLayers;
    default:
      return titles.get(goal as Stage) ?? goal;
  }
}

function describeGoal(g: Goal): string {
  if (typeof g === 'string') return GOAL_TEXT[g];
  return 'state' in g ? `exactly the position ${g.state}` : `pieces ${g.pieces.join(', ')} solved`;
}

function stateText(r: Report, f: Facelets = r.facelets): string {
  const { reached, next } = progress(f);
  const legend = (['U', 'R', 'F', 'D', 'L', 'B'] as Face[])
    .map((k) => `  ${k} = ${r.colourNames[k]}${r.colours?.[k] ? ` ${r.colours[k]}` : ''} (${FACE_WORD[k]} centre)`)
    .join('\n');
  const scheme =
    r.preset || r.body
      ? [`Colour preset: ${r.preset ?? 'unknown'}${r.preset === 'custom' ? ' (user-defined colours)' : ''}. Cube body: ${r.body ?? 'unknown'}.`]
      : [];
  return [
    `Facelets (URFDLB): ${f}`,
    '',
    'Net (letters = the colour of that face centre):',
    asciiNet(f),
    '',
    'Colours on this user\'s cube:',
    legend,
    ...scheme,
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

/** Steps a tool just put on the page, for the in-chat cube. */
export interface Shown {
  title: string;
  start: Facelets;
  steps: ChatViewStep[];
  focus: PieceId[];
}

const STANDARD_COLOURS: Record<Face, string> = { U: '#ffd23f', R: '#ff7a1a', F: '#16a35a', D: '#f4f5f7', L: '#d42d3c', B: '#1f5fd1' };

/** The in-chat cube for the page's latest report (and steps, if a tool just showed some). */
export function chatViewOf(r: Report, opts: { pageLink?: string; shown?: Shown } = {}): ChatView {
  const { reached, next } = progress(r.facelets);
  const sh = opts.shown;
  const fill = (t: string) =>
    t.replaceAll('{start}', r.colourNames[r.startFace] ?? 'start colour').replaceAll('{last}', r.colourNames[OPPOSITE[r.startFace]] ?? 'last-layer colour');
  return {
    facelets: sh?.start ?? r.facelets,
    colours: { ...STANDARD_COLOURS, ...r.colours },
    names: r.colourNames,
    body: r.body ?? '#16171c',
    ...(sh ? { title: sh.title, steps: sh.steps.map((st) => ({ ...st, title: fill(st.title), explain: fill(st.explain) })), focus: sh.focus } : {}),
    caption: `${reached ? `Done: ${reached}` : 'Nothing solved yet'}${next ? ` · next: ${next}` : ' · solved!'}`,
    lang: r.lang.slice(0, 2).toLowerCase(),
    ...(opts.pageLink ? { pageLink: opts.pageLink } : {}),
  };
}

export function createHandlers(relay: Relay, opts: { pageUrl?: string; onShow?: (shown: Shown) => void } = {}) {
  const current = (link: string) => requireReport(relay, link, opts.pageUrl);
  const fromPage = (link: string) => {
    const { report, note } = current(link);
    return { f: report.facelets, note };
  };

  return {
    get_state(link: string, _args: Args<'get_state'> = {}): string {
      const { report, note } = current(link);
      return withNote(note, stateText(report));
    },

    set_state(link: string, args: Args<'set_state'>): string {
      const { report: r } = current(link);
      let f: Facelets;
      if (args.facelets && args.scramble) throw new ToolError('Give either facelets or scramble, not both.');
      if (args.facelets) f = args.facelets;
      else if (args.scramble !== undefined) f = applyMoves(SOLVED, movesOf(args.scramble));
      else throw new ToolError('Give facelets (54 letters) or a scramble (moves from solved).');
      requireValid(f);
      const res = relay.push(link, { type: 'state', facelets: f });
      return `${delivered(res, (n) => `The cube on ${n} open page(s) is now set.`)}\n\n${stateText(r, f)}`;
    },

    apply_moves(link: string, args: Args<'apply_moves'>): string {
      const { report: r } = current(link);
      const f = applyMoves(r.facelets, movesOf(args.moves));
      const res = relay.push(link, { type: 'state', facelets: f });
      return `${delivered(res, (n) => `Applied ${args.moves} on ${n} open page(s).`)}\n\n${stateText(r, f)}`;
    },

    solve_beginner(link: string, args: Args<'solve_beginner'>): string {
      const { f, note } = args.facelets ? { f: args.facelets, note: '' } : fromPage(link);
      requireValid(f);
      let stages;
      try {
        stages = solveBeginner(f, { upTo: args.upTo, cross: args.cross });
      } catch (e) {
        throw new ToolError(`The beginner solver could not solve this position: ${(e as Error).message}`);
      }
      const total = stages.reduce((n, s) => n + s.steps.reduce((m, st) => m + movesOf(st.moves).length, 0), 0);
      return withNote(note, [
        `Beginner's-method solution${args.upTo ? ` up to ${describeGoal(args.upTo)}` : ''}: ${total} moves in ${stages.length} stage(s).`,
        'Text may contain {start}/{last} = start colour / last-layer colour; replace them with the user\'s colour names.',
        '',
        JSON.stringify(stages, null, 2),
      ].join('\n'));
    },

    find_pattern(link: string, args: Args<'find_pattern'>): string {
      const { f, note } = fromPage(link);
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
        return withNote(note, 'No built-in pattern solves a case from this exact position. Use solve_beginner instead.');
      }
      return withNote(note, [
        `${matches.length} built-in pattern(s) work from this position (preTurn = turn the top this way first).`,
        'Text may contain {start}/{last} = start colour / last-layer colour.',
        '',
        JSON.stringify(matches, null, 2),
      ].join('\n'));
    },

    verify(link: string, args: Args<'verify'>): string {
      const { f, note } = args.facelets ? { f: args.facelets, note: '' } : fromPage(link);
      requireValid(f);
      const end = applyMoves(f, movesOf(args.moves));
      const reached = goalReached(end, args.goal);
      const { reached: done } = progress(end);
      return withNote(note, [
        `Goal ${describeGoal(args.goal)}: ${reached ? 'REACHED' : 'NOT reached'}.`,
        `After the moves, done so far: ${done ? describeGoal(done) : 'nothing'}.`,
        `Resulting facelets: ${end}`,
        asciiNet(end),
      ].join('\n'));
    },

    publish_pattern(link: string, args: Args<'publish_pattern'>): string {
      const input = args.pattern;
      const start = input.setup === undefined && input.start === undefined ? current(link).report.facelets : input.start;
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
      const res = relay.push(link, { type: 'pattern', pattern });
      return res.queued
        ? `Pattern "${pattern.name}" verified (id ${pattern.id}). ${QUEUED_TEXT}`
        : `Pattern "${pattern.name}" verified and sent to ${res.pages} open page(s); it is saved there under AI patterns (id ${pattern.id}).`;
    },

    set_colours(link: string, args: Args<'set_colours'>): string {
      requirePage(relay, link, opts.pageUrl);
      const colours: Partial<Record<Face, string>> = {};
      for (const [face, hex] of Object.entries(args.colours ?? {}) as [Face, string][]) {
        if (!HEX_RE.test(hex)) throw new ToolError(`Colour for ${face} must be a hex colour like "#39e75f" or "#3e5", not "${hex}".`);
        colours[face] = normHex(hex);
      }
      if (args.body !== undefined && !HEX_RE.test(args.body)) {
        throw new ToolError(`body must be a hex colour like "#111", not "${args.body}".`);
      }
      const names: Partial<Record<Face, string>> = {};
      for (const [face, name] of Object.entries(args.names ?? {}) as [Face, string][]) {
        const n = name.trim();
        if (!n) throw new ToolError(`The colour name for ${face} is empty.`);
        if (n.length > 20) throw new ToolError(`The colour name for ${face} is too long (max 20 characters): "${n}".`);
        names[face] = n;
      }
      // Without a preset the faces left out keep the page's current colours, so check the result.
      const base = args.preset ? undefined : relay.latest(link)?.colours;
      const merged: Partial<Record<Face, string>> = {
        ...(base ? Object.fromEntries(Object.entries(base).map(([f, h]) => [f, normHex(h)])) : {}),
        ...colours,
      };
      const byHex = new Map<string, Face[]>();
      for (const [face, hex] of Object.entries(merged) as [Face, string][]) byHex.set(hex, [...(byHex.get(hex) ?? []), face]);
      if (byHex.size > 6) throw new ToolError('A cube has at most 6 colours.');
      for (const [hex, faces] of byHex) {
        if (faces.length > 1) {
          throw new ToolError(
            `Faces ${faces.join(' and ')} would both be ${hex}; every face needs its own colour. Give all six faces their colours (opposite faces = the real cube's opposite colours).`,
          );
        }
      }
      if (!args.preset && !Object.keys(colours).length && !Object.keys(names).length && !args.body && !args.startFace) {
        throw new ToolError('Nothing to change: give a preset, colours, names, body or startFace.');
      }
      const msg: Extract<RelayMessage, { type: 'colours' }> = { type: 'colours' };
      if (args.preset) msg.preset = args.preset;
      if (Object.keys(colours).length) msg.colours = colours;
      if (Object.keys(names).length) msg.names = names;
      if (args.body) msg.body = normHex(args.body);
      if (args.startFace) msg.startFace = args.startFace;
      const res = relay.push(link, msg);
      const parts = [
        args.preset && `preset ${args.preset}`,
        Object.keys(colours).length && `colours ${Object.entries(colours).map(([f, h]) => `${f} ${h}`).join(', ')}`,
        Object.keys(names).length && `names ${Object.entries(names).map(([f, v]) => `${f} ${v}`).join(', ')}`,
        args.body && `body ${normHex(args.body)}`,
        args.startFace && `start colour from ${args.startFace}`,
      ].filter(Boolean);
      if (res.queued) return `${QUEUED_TEXT} Colour scheme: ${parts.join('; ')}.`;
      return `Colour scheme sent to ${res.pages} open page(s): ${parts.join('; ')}. The page saves it in its colour settings; call get_state to see the result.`;
    },

    set_cube(link: string, args: Args<'set_cube'>): string {
      const { report: r } = current(link);
      let parsed;
      try {
        parsed = parseCubeGrids(args.faces);
      } catch (e) {
        if (e instanceof CubeInputError) throw new ToolError(`${e.message} Nothing was changed on the page; ask the user to check, then call set_cube again.`);
        throw e;
      }
      return putCube(link, r, parsed.facelets, parsed.names, args, []);
    },

    set_cube_from_photo(link: string, args: Args<'set_cube_from_photo'>): string {
      const { report: r } = current(link);
      const centres = args.faces.map((g) => g[1]?.[1]?.trim().toLowerCase() ?? '');
      const pageStart = r.colourNames[r.startFace]?.trim().toLowerCase();
      const bottom =
        args.bottom ?? (pageStart && centres.includes(pageStart) ? pageStart : centres.includes('white') ? 'white' : (centres[0] ?? ''));
      let loose;
      try {
        loose = solveLooseFaces(args.faces, { bottom, front: args.front });
      } catch (e) {
        if (e instanceof CubeInputError) throw new ToolError(`${e.message} Nothing was changed on the page.`);
        throw e;
      }
      const extra = loose.filled.length ? [`Filled in ${loose.filled.length} unseen sticker(s): ${loose.filled.join('; ')}.`] : [];
      if (!args.bottom) extra.push(`Start colour (bottom) chosen: ${loose.names.D}. If the user builds the first layer from another colour, call again with bottom set to it.`);
      return putCube(link, r, loose.facelets, loose.names, args, extra);
    },

    show_moves(link: string, args: Args<'show_moves'>): string {
      const { report: r, note } = current(link);
      const start = r.facelets;
      requireValid(start);
      requirePage(relay, link, opts.pageUrl);
      const steps =
        args.steps ??
        (args.moves !== undefined ? [{ title: args.title, moves: args.moves, explain: args.explain ?? '' }] : undefined);
      if (!steps?.length) throw new ToolError('Give the moves (or steps) to show.');
      const end = steps.reduce((f, st) => applyMoves(f, movesOf(st.moves)), start);
      if (args.goal !== undefined && !goalReached(end, args.goal)) {
        throw new ToolError(
          `These moves do not reach ${describeGoal(args.goal)} from the user's cube, so nothing was shown. Take the moves from find_pattern or solve_beginner (or check them with verify), then try again.`,
        );
      }
      const { reached, next } = progress(start);
      if (reached && !goalReached(end, reached) && !args.keepAnyway) {
        throw new ToolError(
          `These moves undo the finished ${describeGoal(reached)} on the user's cube, so nothing was shown. Beginner algorithms bring finished pieces back by the end — check the moves with verify or take them from find_pattern / solve_beginner. If breaking it is intended, call again with keepAnyway.`,
        );
      }
      const focus =
        args.focus ??
        (typeof args.goal === 'object' && 'pieces' in args.goal
          ? args.goal.pieces
          : PIECES.filter((p) => !pieceSolved(start, p) && pieceSolved(end, p)));
      const pattern: Pattern = {
        id: `ai/${Date.now()}`,
        source: 'ai',
        stage: STAGE_OF_GOAL[next ?? 'solved'],
        name: args.title,
        ...(args.explain && args.steps ? { description: args.explain } : {}),
        start,
        goal: args.goal ?? { state: end },
        focus,
        steps,
        createdAt: new Date().toISOString(),
      };
      const v = verifyPattern(pattern);
      if (!v.ok) throw new ToolError(`The moves could not be shown: ${v.message}`);
      const res = relay.push(link, { type: 'pattern', pattern, on: 'mine' });
      opts.onShow?.({ title: pattern.name, start, steps, focus });
      const count = steps.reduce((n, st) => n + movesOf(st.moves).length, 0);
      const after = progress(end).reached;
      return withNote(
        note,
        [
          res.queued
            ? `"${pattern.name}" checked. ${QUEUED_TEXT}`
            : `"${pattern.name}" is on My cube on ${res.pages} open page(s): the user can watch it animated and step through it (also saved under Patterns → AI).`,
          `${steps.length} step(s), ${count} moves.${focus.length ? ` Highlighted: ${focus.join(', ')}.` : ''} After it: ${after ? describeGoal(after) : 'no stage finished yet'}.`,
        ].join('\n'),
      );
    },

    teach_solution: (link: string, args: Args<'teach_solution'>): string => teachSolution(link, args),
    set_focus: (link: string, args: Args<'set_focus'>): string => setFocus(link, args),
  };

  /** Show the user's real cube on My cube, switching the colour scheme to theirs if needed. */
  function putCube(
    link: string,
    r: Report,
    f: Facelets,
    names: Record<Face, string>,
    args: { colours?: Record<string, string>; body?: string },
    extra: string[],
  ): string {
    for (const [name, hex] of Object.entries(args.colours ?? {})) {
      if (!HEX_RE.test(hex)) throw new ToolError(`The colour for "${name}" must be a hex colour like "#39e75f", not "${hex}".`);
    }
    if (args.body !== undefined && !HEX_RE.test(args.body)) throw new ToolError(`body must be a hex colour like "#111", not "${args.body}".`);
    const given = Object.fromEntries(Object.entries(args.colours ?? {}).map(([k, v]) => [k, normHex(v)]));

    // Same names on the same faces (and no new hex) = the page's scheme already fits.
    const pageNames = r.colourNames as Partial<Record<Face, string>>;
    const same = (a?: string, b?: string) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();
    const namesFit = r.startFace === 'D' && FACES.every((face) => same(pageNames[face], names[face]));
    const { colours, neon, guessed } = coloursFor(names, { given, page: { names: pageNames, colours: r.colours } });
    const hexFits = FACES.every((face) => {
      const g = Object.entries(given).find(([k]) => same(k, names[face]))?.[1];
      return !g || same(r.colours?.[face] && normHex(r.colours[face]), g);
    });
    const body = args.body ? normHex(args.body) : neon && !namesFit ? '#0a0a0c' : undefined;
    const schemeChanges = !namesFit || !hexFits || (body !== undefined && !same(body, r.body));

    const lines: string[] = [];
    if (schemeChanges) {
      const msg: Extract<RelayMessage, { type: 'colours' }> = { type: 'colours', colours, names: { ...names } };
      if (body) msg.body = body;
      relay.push(link, msg);
      relay.patchLatest(link, { colourNames: { ...names }, colours, ...(body ? { body } : {}), preset: 'custom', startFace: 'D' });
      lines.push(
        `Colour scheme updated to match the real cube: ${FACES.map((face) => `${face} (${FACE_WORD[face]}) ${names[face]} ${colours[face]}`).join(', ')}${body ? `; body ${body}` : ''}. Start colour (first layer, bottom): ${names.D}; last layer: ${names.U}.`,
      );
      if (guessed.length) lines.push(`No colour known for ${guessed.map((g) => `"${g}"`).join(', ')}: used a placeholder. Call set_colours with the right hex if it looks wrong.`);
    }
    const res = relay.push(link, { type: 'state', facelets: f });
    const { reached, next } = progress(f);
    return [
      res.queued ? QUEUED_TEXT : `My cube on ${res.pages} open page(s) now shows the user's cube.`,
      ...lines,
      ...extra,
      '',
      'Read this back to the user and ask them to confirm it matches their cube (each face as they look at it):',
      namedNet(f, names),
      '',
      `Facelets (URFDLB): ${f}`,
      `Done so far: ${reached ? describeGoal(reached) : 'nothing yet'}. Next beginner stage: ${next ? `${next} — ${describeGoal(next)}` : 'none, the cube is solved'}.`,
      'Once the user confirms, call teach_solution to put a step-by-step solution on the page.',
    ].join('\n');
  }

  function teachSolution(link: string, args: Args<'teach_solution'>): string {
    const { report: r, note } = current(link);
    const f = r.facelets;
    requireValid(f);
    const upTo: Goal = args.upTo ?? 'solved';
    if (goalReached(f, upTo)) {
      return withNote(note, `Nothing to teach: My cube already reached ${describeGoal(upTo)}. Use set_cube if the page does not show the user's cube yet.`);
    }
    requirePage(relay, link, opts.pageUrl);
    const lang = r.lang.slice(0, 2).toLowerCase();
    const { stages, titles } = inLanguage(lang, () => {
      try {
        const st = solveBeginner(f, { upTo });
        return { stages: st, titles: new Map(st.map((s) => [s.stage, stageContent(s.stage).title])) };
      } catch (e) {
        throw new ToolError(`The beginner solver could not solve this cube: ${(e as Error).message}`);
      }
    });
    const words = TEACH_WORDS[lang] ?? TEACH_WORDS.en!;
    const steps = stages.flatMap((s) => s.steps.map((st) => ({ ...st, title: `${titles.get(s.stage)}: ${st.title}` })));
    const moveCount = steps.reduce((n, st) => n + movesOf(st.moves).length, 0);
    const first = stages[0]!;
    const pattern: Pattern = {
      id: `ai/${Date.now()}`,
      source: 'ai',
      stage: first.stage,
      name: typeof upTo === 'string' && upTo !== 'solved' ? words.upTo(goalLabel(upTo, titles, words)) : words.full,
      description: words.description(moveCount, stages.length),
      start: f,
      goal: upTo,
      focus: [...new Set(first.steps.flatMap((st) => st.focus ?? []))],
      steps,
      createdAt: new Date().toISOString(),
    };
    const v = verifyPattern(pattern);
    if (!v.ok) throw new ToolError(`The solution did not verify (${v.message}). Nothing was sent; please report this.`);
    const res = relay.push(link, { type: 'pattern', pattern, on: 'mine' });
    opts.onShow?.({ title: pattern.name, start: f, steps, focus: pattern.focus });

    const fill = (s: string) =>
      s.replaceAll('{start}', r.colourNames[r.startFace] ?? 'start colour').replaceAll('{last}', r.colourNames[OPPOSITE[r.startFace]] ?? 'last-layer colour');
    const s0 = steps[0]!;
    return withNote(note, [
      res.queued
        ? `Pattern "${pattern.name}" verified. ${QUEUED_TEXT}`
        : `Pattern "${pattern.name}" verified and sent to ${res.pages} open page(s): it is loaded on My cube (play it step by step) and saved under Patterns → AI.`,
      `${steps.length} steps, ${moveCount} moves, ${stages.length} stage(s):`,
      ...stages.map((s, i) => `  ${i + 1}. ${fill(titles.get(s.stage)!)} — ${s.steps.length} step(s), ${s.steps.reduce((n, st) => n + movesOf(st.moves).length, 0)} moves`),
      '',
      `First step: "${fill(s0.title)}" — moves ${s0.moves}`,
      `Explanation: ${fill(s0.explain)}`,
      '',
      `Coach the user through the first step in their language (${r.lang}); the page shows each step's moves and text. Never invent moves.`,
    ].join('\n'));
  }

  function setFocus(link: string, args: Args<'set_focus'>): string {
    requirePage(relay, link, opts.pageUrl);
    const pieces = args.pieces as PieceId[];
    const res = relay.push(link, { type: 'focus', pieces });
    return delivered(res, (n) =>
      pieces.length ? `Skeleton focus set to ${pieces.join(', ')} on ${n} open page(s).` : `Focus cleared on ${n} open page(s).`,
    );
  }
}

export type Handlers = ReturnType<typeof createHandlers>;
