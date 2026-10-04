# Cube Coach — plan

A web page for **learning Rubik's cube patterns**: turn a 3D cube by hand, set up a position,
pick a prepared pattern or ask an AI how to solve a case, and step through the answer as an
animation — forwards and backwards — with a skeleton mode that fades everything except the
pieces you care about. Works on desktop and phone.

Guiding rule: **keep it simple, lean on libraries, write as little cube code as possible.**

**Audience: beginners.** Teach what gives a beginner *consistent* results — the beginner's
layer-by-layer method with few, repeated algorithms — never the shortest solution. Plain words
everywhere; notation is always explained (legend with layer highlight).

---

## 1. Scope

**v1**
1. 3D cube you can turn by touch, mouse or keyboard.
2. Set up a position: by turning, by scramble string, or by painting stickers.
3. **Pattern library** to pick from: built-in beginner-method patterns, patterns the AI made,
   and your own.
4. Pick a case ("first-layer cross", "second-layer edge", "last-layer cross", …) and ask the AI.
5. Any pattern plays as **steps** (moves + short explanation), steppable back and forth.
6. **Skeleton mode**: only the focus pieces stay visible/coloured.
7. **MCP endpoint** so Claude (Code / Desktop) can read/set the cube and push a pattern to the
   open page.
8. **Mobile**: same features on a phone, portrait and landscape.
9. **Your cube's colours**: swap the colour scheme to match the cube in your hand (§6).
10. **Notation legend**: a compact legend of moves and keyboard shortcuts; hovering an entry
    (tap-and-hold on a phone) highlights the layer it turns on the 3D cube, with an arrow for
    the direction.
11. **Learn mode** (guided course): the seven beginner stages in order — short intro, the
    stage's patterns, then "try it yourself" on a fresh position; progress saved in the browser.

**Decided**
- Runs on the **dev server**, reached via its preview URL. **No login.**
- **Static page, optional relay.** The page is plain static files (free static hosting later:
  GitHub Pages / Cloudflare Pages). Everything works without a server except the AI
  connection; if the relay is down, that part shows "unavailable". On the dev server both run
  side by side.
- **No backend storage.** Everything you own (current cube, your patterns, AI patterns) lives in
  the browser (localStorage). The server is stateless apart from a short-lived in-memory relay
  that exists only so MCP can reach an open page (see §4).
- **English only for now, translation-ready.** All UI text, stage intros and built-in pattern
  texts live in one language file from day one (no text hard-coded in components), so adding
  German or another language later is just translating that file.
- **Beginner's method first.** CFOP (F2L / OLL / PLL) is a later extension of the same library.

**No built-in AI, by design.** The tool is free and hosting must stay minimal: the
server never calls an AI and holds no API key. The page links to a **"Connect your AI"** help
page (MCP address, link code, tool list, example setup for Claude Desktop / Claude Code);
users connect their own AI or use the tool without one. Every feature works without AI.

**Later, not v1**: CFOP library, extra drills/trainers beyond Learn mode, PWA,
other cube sizes.

---

## 2. The one important decision: the AI explains, a library guarantees

Language models are unreliable at producing correct move sequences. So the AI never invents
moves unchecked:

- **cubing.js** simulates and verifies. Every pattern is replayed before it's accepted; if it
  doesn't reach its goal it's rejected and the AI is told why.
- Moves come from a **beginner-method solver** (stage by stage, using the same algorithms as
  the built-in patterns) or the **pattern library**. The optimal solver in cubing.js is used
  only for scrambles and checks — never taught.
- The AI's job is choosing the approach, grouping moves into steps and **explaining** them.

---

## 3. Stack — what the libraries give us for free

| Need | Library | Notes |
|---|---|---|
| 3D cube, turning, animation | **Three.js** — our own small renderer | cubing.js's 3D player can't do custom colours, see-through pieces or swipe-to-turn (checked against cubing@0.63.8), so we draw the cube ourselves from cubing.js state. |
| Cube model, notation, inverse, simplify | **cubing.js** (`cubing/alg`, `cubing/kpuzzle`) | Same code in browser and Node. |
| Skeleton mode | our renderer | Non-focus pieces get a translucent material; focus pieces stay solid. |
| Full solve, random scrambles | **cubing.js** `cubing/search` | Runs in the browser and in Node (≥ 22.3). |
| Case matching | our pattern library + cubing.js | "Which pattern applies here" = try each algorithm (× 4 top-layer turns) and keep those that reach the goal. No recogniser to write. |
| Page UI | **React + Vite + Tailwind**, **React Three Fiber** for the cube | Bottom sheet on mobile via `vaul`. |
| Translations | **react-i18next** | One JSON file (`en`) for now; built-in pattern texts keyed by pattern id. Another language = another file. |
| Local storage | `localStorage` behind one tiny module, **zod**-validated | Export/import JSON and share-by-URL for moving patterns between devices. |
| Relay server (optional) | **Hono** on Node | Only the MCP endpoint and the relay. The page is static files and works without it. |
| MCP | **@modelcontextprotocol/sdk** | Streamable HTTP at `/mcp`. |
| Tests | Vitest, Playwright (desktop + mobile emulation) | |

**One package, not a monorepo:** `src/web` (page), `src/server` (MCP + relay),
`src/shared` (pattern schema, cube helpers, built-in pattern library).

### Reused code (copied with licence notice — see docs/adr/0001)
| What | From | Licence |
|---|---|---|
| Swipe-to-turn maths | pengfeiw/rubiks-cube (cross-check Aaron-Bird/rubiks-cube) | MIT |
| 2D paint net, beginner-stage solver framework | danimall/rubik-learning-app | MIT |
| Painted-cube validation (missing piece, flip, twist, parity) | min2phase.js `verify` | MIT option |
| cubing.js state → 54-sticker string | cubing.js `convert.ts` | MPL-2.0 |
| CFOP algorithm data (later) | Darguima/FridrichTrainer | MIT |

### What we still write ourselves
- **The 3D cube** (Three.js): 26 cubies coloured from the colour scheme, layer-turn animation,
  swipe-to-turn on stickers, orbit/zoom via Three.js `OrbitControls`, translucent skeleton
  material, layer highlight for the legend. It only *renders* cubing.js state — it never owns
  cube logic. **Spike it first** (M1).
- **Step player**: a small queue that animates moves forwards or backwards (inverse move);
  steps are just index ranges into the move list.
- **54-sticker ↔ cubing.js state conversion** for the paint editor (cubing.js has none).
- **Sticker painting** for setup (a flat 2D net — simpler and better on a phone than 3D).
- Glue: local storage, the relay, pattern verification.

---

## 4. Where state lives

```
               browser (localStorage)                              server (stateless)
 ┌───────────────────────────────────────────┐          ┌────────────────────────────────┐
 │ current cube, my patterns, AI patterns,   │◀── SSE ──│ relay: link id → open page     │
 │ settings, link id (random, made locally)  │── POST ─▶│ (in memory, nothing persisted) │
 └───────────────────────────────────────────┘          └──────────────▲─────────────────┘
                                                                       │ MCP
                                                         Claude Code / Claude Desktop
```

- The browser makes a random **link code** once and keeps it. The page shows the ready-made
  MCP address `<preview-url>/mcp?link=abc123` with a copy button; Claude is configured with it
  once and never needs the code in a chat.
- The code is **editable**: type the same code on phone and laptop and both receive what the
  AI sends (ask on the laptop, watch on the phone). Every open page with that code gets the push;
  `get_state` returns the most recently changed one.
- While the page is open it holds an SSE connection to the relay and reports its current cube
  state. That's the only thing the server knows, and only while the page is open. A server
  restart loses nothing — the page reconnects and reports again.
- MCP tools act on a link id: read the cube, set it, push a pattern. The page receives the
  pattern, verifies it, shows it and saves it under **AI patterns** in localStorage.
- No page open = MCP tools say "no page connected for this link".

---

## 5. Patterns

One format for all three sources (built-in, AI, mine):

```json
{
  "id": "beginner/l2-right",
  "name": "Second layer — edge goes right",
  "source": "builtin",
  "stage": "Second layer",
  "setup": "U F' U' F U R U' R'",
  "goal": "f2l",
  "focus": ["FR"],
  "steps": [
    { "title": "Move away", "moves": "U R U' R'", "explain": "Turn the top away, lift the right slot out." },
    { "title": "Re-pair",   "moves": "U' F' U F", "explain": "Bring the front face back down — edge lands in the slot." }
  ]
}
```

- `setup` = start position (applied to a solved cube), `goal` = what "done" means for the
  verifier, `focus` = skeleton pieces.
- **Picking a pattern**: library panel with tabs Built-in / AI / Mine, grouped by stage.
  Tap one → cube jumps to its setup, steps load into the player.
- **Saving your own**: set up a position, add moves (by turning or typing), split into steps,
  name it → "Mine". Verified before saving.
- **Asking your AI from a position**: "Copy question for your AI" copies a ready-to-paste
  prompt with the link code and the current case; next to it, a link to the "Connect your AI"
  help page.

### The algorithm set we teach (fixed)

Six algorithms, nothing else. The beginner solver, built-in patterns and Learn mode all use
exactly these:

| Stage | Algorithm |
|---|---|
| First-layer corners | `R U R' U'` repeated until the corner is solved |
| Second-layer edge → right / → left | `U R U' R' U' F' U F` / `U' L' U L U F U' F'` |
| Last-layer cross | `F R U R' U' F'` |
| Last-layer edges | `R U R' U R U2 R'` |
| Last-layer corners position | `U R U' L' U R' U' L` |
| Last-layer corners twist | `R' D' R D` repeated per corner, only `U` between corners |

The copied solver framework (danimall) is kept for its structure; its algorithm choices are
replaced by this set.

**First-layer cross**: Learn mode and the solver teach the **daisy** (gather the four
start-colour edges around the opposite centre, then bring each down with a double turn once it
matches its side centre). A few **direct-cross** patterns sit in an optional "Next level" group;
the solver produces them only when explicitly asked.

### Built-in beginner patterns (layer-by-layer method)

Shown here with standard colours (white = first layer, yellow = last layer); in the app the names follow your colour scheme (§6). Standard orientation: white on the bottom when solving layers 1–2 (white top for the cross,
then flip), yellow on top for the last layer. Each entry becomes a pattern with a setup that
produces exactly that case, so the learner sees the case *and* its solution.

| Stage | Pattern | Algorithm | Focus |
|---|---|---|---|
| 1. First-layer cross | Daisy: yellow centre, 4 white edges around it, then each down with F2 | intuitive, `F2` per edge | white edges |
| 1. First-layer cross | Edge on top, aligned | `F2` | that edge |
| 1. First-layer cross | Edge flipped in the slot | `F' U' R U` (variant) | that edge |
| 2. First-layer corners | Corner above its slot, white facing right | `R U R' U'` × 1 | corner |
| 2. First-layer corners | White facing front | `R U R' U'` × 5 | corner |
| 2. First-layer corners | White facing up | `R U R' U'` × 3 | corner |
| 2. First-layer corners | Corner stuck in the wrong slot | `R U R' U'` to lift it out, then as above | corner |
| 3. Second layer | Edge goes right | `U R U' R' U' F' U F` | edge |
| 3. Second layer | Edge goes left | `U' L' U L U F U' F'` | edge |
| 3. Second layer | Edge stuck flipped in a slot | insert any top edge there to pop it out, then as above | edge |
| 4. Last-layer cross | Dot → L → line → cross | `F R U R' U' F'` (repeat; L at back-left, line horizontal) | top edges |
| 5. Last-layer edges | Swap edges into place (two adjacent correct at back & right) | `R U R' U R U2 R' U` | top edges |
| 6. Last-layer corners position | Cycle corners (correct one at front-right) | `U R U' L' U R' U' L` | top corners |
| 7. Last-layer corners orient | Twist each corner at front-right, turn only U between | `R' D' R D` × 2 or × 4 | one corner at a time |

Plus a **"Pretty patterns"** group just for fun and for testing the player: checkerboard
`M2 E2 S2`, cube-in-cube, superflip.

The table is the starting point; every algorithm gets a test in M3 (setup + moves must reach
the goal), and the exact setups/variants are fixed then.

### MCP tools

`get_state`, `set_state`, `apply_moves`, `solve_beginner` (stage-by-stage beginner solution), `find_pattern` (library patterns
that work from this state), `verify` (does this sequence reach this goal), `publish_pattern`
(verified, then pushed to the page and saved there as an AI pattern), `set_focus`.
Plus an MCP *prompt* "teach-this-case" that tells the AI to explain step by step in beginner terms.

---

## 6. Your cube's colours

Not every cube is white/yellow/red/orange/blue/green. Example: a black cube with octagon
stickers in green, purple, orange, yellow, pink and blue (no white, no red). The page must look
like the cube in your hand, or recognising a case is hard.

- **Colour scheme setting**: assign a colour to each of the six faces (U, D, F, B, R, L) with a
  colour picker, plus an optional name per colour ("pink"). Body colour: black / white /
  stickerless. Stored in localStorage like everything else.
- **Presets**: Standard (Western), Japanese, and "Neon on black" (the cube above) as starting
  points; "custom" for anything else.
- **Start colour**: which colour the first layer is built from. Each preset sets a default
  (white for Standard); the user can change it. Stage names follow it: "green cross", and the
  opposite colour for the last layer.
- Colours **and colour names** are editable; everything is stored in the browser.
- **Easiest setup from your own cube**: hold it solved, pick the top colour and the front colour
  — opposite pairs are asked once (or taken from the preset), the rest follows.
- **Patterns are colour-neutral.** They're stored by face (U/D/F…), never by colour. Names and
  explanations use roles, filled in with *your* colour names when shown: "first-layer cross" is
  shown as "green cross" on the neon cube and "white cross" on a standard one. The AI gets your
  colour names through `get_state`, so its explanations match your cube too.
- The sticker-paint net uses your palette, so painting from the cube in your hand is one-to-one.
- Optional, later: sticker shape (square / rounded / octagon) for an even closer look.

Because we draw the cube ourselves, recolouring is just materials — no library limits.

---

## 7. Mobile

- **Layout:** portrait = cube on top, controls in a bottom sheet (Patterns / Player / Setup
  tabs); landscape and desktop = cube left, panel right. Plain Tailwind breakpoints.
- **Gestures:** swipe on a sticker turns a layer, drag on background orbits, pinch zooms.
  `touch-action: none` on the cube so the page never scrolls while turning.
- Tap targets ≥ 44 px, player controls in thumb reach, move bar scrolls horizontally.
- Safe-area insets for notch/home bar.
- Verified with Playwright device emulation (iPhone, Pixel) and on a real phone via the preview URL.

---

## 8. Milestones

| # | Milestone | Done when |
|---|---|---|
| M0 | Scaffold: Vite + React + Tailwind, Hono server, Vitest, Playwright; running on the dev server with a preview URL; static Three.js cube from cubing.js state | the preview URL shows a cube in the "Neon on black" colours on a phone |
| M1 | **Turning**: swipe-to-turn, orbit/zoom, move bar, keyboard, undo, notation legend with layer highlight | turning feels natural on a real phone; the cube's state always matches cubing.js |
| M2 | **Setup** + local storage: colour scheme, scramble input, 2D paint net with validation, cube survives reload, share URL | your cube's colours are set in under a minute; invalid positions show a plain reason; reload and URL keep the state |
| M3 | **Patterns + player**: pattern format, built-in beginner library (all tested), library panel, step player | every built-in pattern plays both ways and ends at its goal |
| M4 | **Skeleton mode**: focus from the pattern or by tapping pieces | focus pieces stay visible through every move |
| M5 | **My patterns**: record, split into steps, name, save, export/import | a saved pattern survives reload and imports on another device |
| M6 | **Learn mode**: stage list in order, intro text per stage, "try it yourself" (user turns, engine checks the stage goal, hint = next step of the pattern), progress in the browser | a beginner can go from stage 1 to 7 without leaving the page |
| M7 | **Relay + MCP + "Connect your AI" help page** | in Claude Code: "teach me how to insert this second-layer edge" → verified pattern appears on the phone and is saved under AI patterns |

M0 → M1 → M3 is the critical path. M2, M4 and M5 can run in parallel after M1.

---

## 9. Risks

| Risk | Mitigation |
|---|---|
| AI produces wrong moves | everything verified before it's shown or saved; moves should come from `solve` / `find_pattern` |
| Swipe-to-turn feels wrong on phones | build it first (M1), tune on a real device; move bar as fallback |
| cubing.js logic APIs change between versions | we only use its logic (alg, kpuzzle, search); pin the version; wrap it in one small module |
| Browser storage cleared → own patterns lost | export/import JSON and share-by-URL; say so in the UI |
| Anyone with the link id can push to your page | id is random and long; relay only holds live connections, nothing to steal; acceptable without login |

---

## v0.2 — rework after first use (2026-10-04)

Feedback: rotating the view happened too easily instead of turning a layer; too many controls
at once; patterns didn't make sense on the user's own cube. Changes:

- **Turning wins**: touches on or near the cube turn layers; orbit only clearly outside it.
  View lock + three preset views (front-right, front-left, from below).
- **Three modes**, each with only its own controls: **Learn** (course, example cube, player
  inline), **Patterns** (library + player, Example ↔ My cube switch), **My cube** (move bar,
  undo/redo, set-up tools, "What's next?" from the solver). Settings (gear): colours, legend,
  my recordings, connect your AI.
- **Two cubes**: My cube and Example, stored separately. A pattern can be played on My cube
  only if it fits; otherwise the page says why and offers the next step for your cube.
