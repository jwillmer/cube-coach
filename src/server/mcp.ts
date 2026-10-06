// MCP server for one link code. Stateless: a fresh server + transport per HTTP request.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { readFile } from 'node:fs/promises';
import { CHAT_VIEW_URI } from '@shared/chatView';
import type { Relay } from './relay';
import { type Handlers, type Shown, ToolError, chatViewOf, createHandlers, inputs } from './tools';

/** The in-chat cube (MCP App): one self-contained HTML file built by `npm run build:app`. */
const CHAT_APP_HTML = process.env.CHAT_APP_HTML ?? 'dist-app/cube-app.html';
const APP_MIME = 'text/html;profile=mcp-app';
/** Tools whose result Claude shows as the in-chat cube. */
const MISSING_APP = '<!doctype html><p style="font:14px sans-serif">The cube view is not built on this server (npm run build:app).</p>';
const VIEW_TOOLS = new Set(['get_state', 'set_state', 'apply_moves', 'set_colours', 'set_cube', 'set_cube_from_photo', 'show_moves', 'teach_solution']);

export const SERVER_INSTRUCTIONS = `Cube Coach connects you to a Rubik's cube page that a beginner has open.
You are a patient tutor for the beginner's layer-by-layer method.
- Always call get_state first. It shows the cube, the user's own colours and colour names and which stage comes next.
- From photos of the user's real cube, use set_cube_from_photo: just list each face's colours as seen in the photo, in any rotation, "?" for stickers you cannot see — the server works out how the faces fit together and fills in hidden stickers. Two photos from opposite corners show all six faces; ask for them if faces are missing.
- Recommended flow when the user wants help with their real cube: get_state → if they describe or photograph their cube, set_cube_from_photo (photos) or set_cube (six faces as grids of the colour names on their cube; it also switches the page to their colours) → read the returned net back and let the user confirm or correct it → teach_solution (a verified, stage-by-stage solution of their cube appears on the page, on My cube and under Patterns → AI) → explain the first step in the user's language, then the next when they are ready.
- If set_cube reports a problem, tell the user which sticker to re-check (it names face, row and column) instead of guessing.
- To only change colours (no cube), use set_colours.
- Whenever you tell the user moves to do, also call show_moves with them, so they appear on the page to watch animated and step through. Never give moves only in the chat.
- Never invent moves. Take moves from teach_solution, solve_beginner or find_pattern, and check anything else with verify.
- Teach one stage at a time in small steps (a few moves each) with plain words. Explain notation when you use it (R = turn the right side clockwise, ' = the other way).
- Use the user's colour names (e.g. "green cross"), not standard colours.
- Show your lesson on the page with publish_pattern; it is verified before it appears. Use set_focus to highlight the pieces you talk about.
- On a phone the page goes to the background while the user talks to you. You can still read the cube as it was last; if the page is in the background, your changes are queued and appear when the user returns to it; tell the user to switch back to the Cube Coach tab, and give them the page link from the end of the tool result if they cannot find it.
- Be encouraging.`;

const TEACH_PROMPT = `Teach me the next step on my cube, using the Cube Coach tools.
1. Call get_state to see my cube, my colour names and the next beginner stage.
2. If I described or photographed my real cube and the page does not show it yet, call set_cube_from_photo (photos: faces in any rotation, "?" for unseen stickers) or set_cube with my six faces as colour names (it also switches the page to my colours). Show me the net it returns and let me confirm or correct it before going on.
3. Call teach_solution (upTo the next stage, or the whole solve if I want that). It puts a verified, step-by-step solution of my cube on the page. Never make up moves yourself.
4. Explain the first step in my language with my colour names: which piece moves where and why, and any notation you use. Use set_focus to highlight the pieces you talk about.
5. Tell me in a few friendly sentences what to watch for, and keep it encouraging. For a single case, find_pattern + publish_pattern also work.`;

const DESCRIPTIONS: Record<keyof Handlers, string> = {
  get_state:
    "Read the cube on the user's open page: the 54 facelets (URFDLB order), a text net, the user's colour names and start colour, how far the beginner's method has got and which stage is next, and the pattern loaded on the page. Call this first.",
  set_state:
    "Set the cube on the user's page to a position, given either as 54 facelets or as scramble moves from solved. The position is checked first. Use only when the user asks for a new position.",
  apply_moves: "Turn the cube on the user's page by these moves (e.g. to show where a case comes from). Returns the new state.",
  solve_beginner:
    "The beginner's-method solution for the page cube, stage by stage, as small steps with moves and plain explanations. These are the only moves you should teach. Set upTo to stop at a stage (e.g. 'cross'). Text uses {start}/{last} for the start / last-layer colour names.",
  find_pattern:
    'Find built-in beginner patterns that solve a case from the current position (each tried with a top-layer pre-turn U, U\' or U2 if needed) without breaking finished stages. Good for "which algorithm do I use here?"',
  verify:
    'Check whether a move sequence reaches a goal from the page cube (or a given position). Returns yes/no and the resulting position. Use it before teaching any moves that did not come from solve_beginner or find_pattern.',
  publish_pattern:
    "Show a lesson on the user's page as a playable pattern (steps of moves + explanations). The server replays it and rejects it with a reason if it does not reach its goal; on success the page loads it and saves it under AI patterns. Without setup/start, the current page cube is the start.",
  set_colours:
    "Change the page's colour scheme so it looks like the user's real cube (e.g. from a photo). Faces are the cube's solved sides in the page's orientation: D = bottom, the start colour the first layer is built from; U = top (the colour opposite D); F = front, B = back, R = right, L = left. Opposite faces must get the colours that are opposite on the user's real cube (U/D, F/B, R/L); every face needs its own colour. Colours are CSS hex (#rgb or #rrggbb). Give a preset to start from a built-in scheme, then override what differs. Also set names in the user's language (e.g. \"lila\" for German purple), so the page and your explanations use the user's words. Stored in the user's browser, like choosing colours in the page settings.",
  set_cube:
    "Put the user's real cube on the page (My cube), from a photo or their description: six faces as 3×3 grids of the colour NAMES on their cube. The centres define the colours; the cube is checked (sticker counts, duplicate or impossible pieces, twisted corner, flipped edge, parity) and problems are explained in the user's colour words with the face, row and column to re-check. If the colours or names differ from the page, the page's colour scheme is switched to them too (the given D = bottom = start colour). Returns a net in the user's colour names: read it back and let the user confirm it. Then call teach_solution.",
  show_moves:
    "Show moves on the user's page (My cube) as a playable pattern, starting from the cube as the page shows it: the user watches them animated and steps back and forth while turning their real cube. Use it every time you give the user moves, e.g. to answer \"how do I get this piece there?\". Give one block (moves + explain) or small steps. The moves are replayed first: with a goal they must reach it, and moves that undo a finished stage are refused. The pieces brought home are highlighted.",
  set_cube_from_photo:
    "Put the user's real cube on the page (My cube) from photos: send the six faces in any order and any rotation, each as 3×3 colour NAMES as seen looking straight at that face, with \"?\" for stickers you cannot see. The server tries every way the faces fit together, keeps the one that is a real cube, fills in the unseen stickers when only one answer fits, and switches the page to the cube's colours. If something does not fit it names the sticker to re-check (face number as you sent it, row, column). Returns a net to read back to the user; then call teach_solution. Prefer this over set_cube for photos.",
  teach_solution:
    "Solve the user's My cube with the beginner's method and put it on the page as a verified pattern, grouped by stage: it is loaded on My cube (to step through while turning the real cube) and saved under Patterns → AI, in the page language. upTo stops at a stage (default: solved). Returns the stages, step and move counts and the first step's explanation for you to coach from.",
  set_focus:
    "Highlight pieces on the user's page in skeleton mode (everything else turns see-through). Piece ids like 'FR' (front-right edge) or 'DRF' (bottom-right-front corner). Empty list clears it.",
};

export function createMcpServer(relay: Relay, link: string, opts: { pageUrl?: string } = {}): McpServer {
  const { pageUrl } = opts;
  let shown: Shown | undefined;
  const handlers: Handlers = createHandlers(relay, { pageUrl, onShow: (s) => (shown = s) });
  const server = new McpServer({ name: 'cube-coach', version: '1.0.0' }, { instructions: SERVER_INSTRUCTIONS });
  // The user often asks "where is the page?" — every answer carries the paired page link.
  const pageLink = pageUrl ? `${pageUrl}/#link=${link}` : undefined;
  const linkLine = pageLink ? `\n\nPage link for the user (opens Cube Coach paired with you): ${pageLink}` : '';

  // Every tool registered below; the cube tools also name the in-chat cube and send it its data.
  const registerTool = ((name: string, config: Record<string, unknown>, cb: unknown) =>
    server.registerTool(
      name,
      VIEW_TOOLS.has(name) ? { ...config, _meta: { ui: { resourceUri: CHAT_VIEW_URI }, 'ui/resourceUri': CHAT_VIEW_URI } } : config,
      cb as never,
    )) as unknown as typeof server.registerTool;
  const withView = (name: string, result: { content: { type: 'text'; text: string }[]; isError?: boolean }) => {
    const r = relay.latest(link);
    if (!VIEW_TOOLS.has(name) || result.isError || !r) return result;
    return { ...result, structuredContent: { ...chatViewOf(r, { pageLink, shown }) } };
  };

  const run = (fn: () => string) => {
    try {
      return { content: [{ type: 'text' as const, text: fn() + linkLine }] };
    } catch (e) {
      const text = e instanceof ToolError ? e.message : `Something went wrong: ${(e as Error).message}`;
      return { content: [{ type: 'text' as const, text: text.includes('#link=') ? text : text + linkLine }], isError: true };
    }
  };

  const readOnly = { readOnlyHint: true, openWorldHint: false };
  const changesPage = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

  registerTool(
    'get_state',
    { description: DESCRIPTIONS.get_state, inputSchema: inputs.get_state, annotations: readOnly },
    () => withView('get_state', run(() => handlers.get_state(link, {}))),
  );
  registerTool(
    'set_state',
    { description: DESCRIPTIONS.set_state, inputSchema: inputs.set_state, annotations: changesPage },
    (args) => withView('set_state', run(() => handlers.set_state(link, args))),
  );
  registerTool(
    'apply_moves',
    { description: DESCRIPTIONS.apply_moves, inputSchema: inputs.apply_moves, annotations: changesPage },
    (args) => withView('apply_moves', run(() => handlers.apply_moves(link, args))),
  );
  registerTool(
    'solve_beginner',
    { description: DESCRIPTIONS.solve_beginner, inputSchema: inputs.solve_beginner, annotations: readOnly },
    (args) => withView('solve_beginner', run(() => handlers.solve_beginner(link, args))),
  );
  registerTool(
    'find_pattern',
    { description: DESCRIPTIONS.find_pattern, inputSchema: inputs.find_pattern, annotations: readOnly },
    (args) => withView('find_pattern', run(() => handlers.find_pattern(link, args))),
  );
  registerTool(
    'verify',
    { description: DESCRIPTIONS.verify, inputSchema: inputs.verify, annotations: readOnly },
    (args) => withView('verify', run(() => handlers.verify(link, args))),
  );
  registerTool(
    'publish_pattern',
    { description: DESCRIPTIONS.publish_pattern, inputSchema: inputs.publish_pattern, annotations: changesPage },
    (args) => withView('publish_pattern', run(() => handlers.publish_pattern(link, args))),
  );
  registerTool(
    'set_colours',
    { description: DESCRIPTIONS.set_colours, inputSchema: inputs.set_colours, annotations: changesPage },
    (args) => withView('set_colours', run(() => handlers.set_colours(link, args))),
  );
  registerTool(
    'set_cube',
    { description: DESCRIPTIONS.set_cube, inputSchema: inputs.set_cube, annotations: changesPage },
    (args) => withView('set_cube', run(() => handlers.set_cube(link, args))),
  );
  registerTool(
    'show_moves',
    { description: DESCRIPTIONS.show_moves, inputSchema: inputs.show_moves, annotations: changesPage },
    (args) => withView('show_moves', run(() => handlers.show_moves(link, args))),
  );
  registerTool(
    'set_cube_from_photo',
    { description: DESCRIPTIONS.set_cube_from_photo, inputSchema: inputs.set_cube_from_photo, annotations: changesPage },
    (args) => withView('set_cube_from_photo', run(() => handlers.set_cube_from_photo(link, args))),
  );
  registerTool(
    'teach_solution',
    { description: DESCRIPTIONS.teach_solution, inputSchema: inputs.teach_solution, annotations: changesPage },
    (args) => withView('teach_solution', run(() => handlers.teach_solution(link, args))),
  );
  registerTool(
    'set_focus',
    { description: DESCRIPTIONS.set_focus, inputSchema: inputs.set_focus, annotations: changesPage },
    (args) => withView('set_focus', run(() => handlers.set_focus(link, args))),
  );

  server.registerResource(
    'cube-view',
    CHAT_VIEW_URI,
    { title: 'Cube', description: 'The cube and its steps, shown in the chat.', mimeType: APP_MIME },
    async () => ({ contents: [{ uri: CHAT_VIEW_URI, mimeType: APP_MIME, text: await readFile(CHAT_APP_HTML, 'utf8').catch(() => MISSING_APP) }] }),
  );

  server.registerPrompt(
    'teach-this-case',
    {
      title: 'Teach this case',
      description: 'Look at my cube and teach me the next beginner step, verified and shown on the page.',
      argsSchema: { focus: z.string().optional().describe('Optional: what you want to learn, e.g. "second layer"') },
    },
    ({ focus }) => ({
      messages: [
        {
          role: 'user' as const,
          content: { type: 'text' as const, text: focus ? `${TEACH_PROMPT}\n\nI want to learn: ${focus}` : TEACH_PROMPT },
        },
      ],
    }),
  );

  return server;
}

/** Handle one MCP HTTP request (stateless Streamable HTTP, JSON responses). */
export async function handleMcpRequest(relay: Relay, link: string, req: Request): Promise<Response> {
  const server = createMcpServer(relay, link, { pageUrl: publicOrigin(req) });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    // JSON responses are complete once returned; free the per-request server.
    void server.close();
  }
}

/**
 * The page's public address as the user sees it (behind the preview proxy the request URL is
 * loopback), for the pairing link in "no page connected" errors. PUBLIC_URL overrides it.
 */
function publicOrigin(req: Request): string | undefined {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, '');
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  if (!host) return undefined;
  const proto = req.headers.get('x-forwarded-proto') ?? (host.startsWith('127.') || host.startsWith('localhost') ? 'http' : 'https');
  return `${proto.split(',')[0]!.trim()}://${host}`;
}
