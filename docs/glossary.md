# Glossary

The words used in the app, the code and these docs.

- **Audience** — beginners learning to solve the cube, reached via shared links. Everything is explained in plain words; notation is never assumed (legend + hover highlight).
- **Teaching principle** — teach the method a beginner gets consistent results with (beginner's layer-by-layer method, few algorithms, repeated), never the shortest solution.
- **Case** — a cube situation worth learning, defined by a start position and a goal (e.g. "second-layer edge goes right").
- **Goal** — what "done" means for a case, checked by the engine (e.g. first-layer cross solved, whole cube solved); a goal ignores pieces it doesn't name.
- **Pattern** — a case plus its solution, split into steps, with a name, stage and focus pieces. Sources: built-in, AI, mine.
- **Step** — a short move sequence within a pattern with a title and a one-line explanation; the unit of "previous / next" in the player.
- **Stage** — a phase of the beginner's method (first-layer cross … last-layer corners orient); patterns are grouped by stage.
- **Focus pieces** — the pieces a pattern (or step) is about; they stay visible in skeleton mode.
- **Skeleton mode** — view where every piece except the focus pieces is faded, so you can follow how the focus pieces travel.
- **Colour scheme** — the user's mapping of the six faces to colours and colour names, so the page looks like the cube in their hand. Each preset has a default; the user can change colours and names (stored in the browser). Patterns are stored by face, never by colour.
- **Start colour** — the colour the first layer is built from (shown on the bottom face); defaults per preset (white for Standard), user can change it. Stage names use it ("green cross") and the opposite colour for the last layer.
- **Link** — the code that connects open pages to an AI via MCP. Random per browser but editable, so several devices can share one link and all receive what the AI sends. The server only relays while a page is open and stores nothing.
- **Verified** — a pattern whose setup plus moves was replayed by the engine and reaches its goal; only verified patterns are shown or saved.
- **Learn mode** — the guided course: the seven stages in order, each with a short intro, its patterns and a try-it-yourself check; progress is kept in the browser.
- **Try it yourself** — the user performs a stage or step by turning the cube; the engine checks whether the stage goal is reached and can show the next step as a hint.
- **Your AI** — an AI the user brings and connects through the MCP endpoint (e.g. Claude). The tool itself has no built-in AI and never pays for one; everything works without AI.
- **Algorithm set** — the six fixed algorithms the tool teaches (see [the method](method.md)); solver, patterns and Learn mode use only these.
- **Daisy** — the taught way to make the first-layer cross: start-colour edges gathered around the opposite centre, then each brought down with a double turn.
- **Next level** — optional pattern group beyond the beginner method (e.g. direct cross); never part of Learn mode.
- **Language** — English (default), German and Swedish. Every text the page shows lives in language files, so another language is a translation, not a code change.
- **Mode** — the three ways to use the page, each showing only its own controls: **Learn** (guided course), **Patterns** (watch examples), **My cube** (mirror and solve your real cube).
- **My cube** — the user's own cube state, kept in the browser; only changed by the user (or their AI). Never touched by examples or practice.
- **Example cube** — the cube patterns and practice play on, separate from My cube. In Patterns the user can switch a pattern onto My cube if it fits.
- **Fits** — a pattern fits a cube when (after lining up the top layer) its moves solve that case there and the earlier stages are already done.
- **View lock / view presets** — freeze the camera so every drag turns a layer; presets (front-right, front-left, from below) match how you hold a real cube.
