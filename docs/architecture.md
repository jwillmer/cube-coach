# Architecture

Cube Coach is a static web page. A small optional server connects it to an AI.

```
 Browser                                         Server (optional)
 ┌──────────────────────────────┐               ┌───────────────────────────┐
 │ page: 3D cube, lessons       │◀── events ────│ relay: link code → pages  │
 │ saved data: localStorage     │─── my cube ──▶│ in memory only            │
 └──────────────────────────────┘               └─────────────▲─────────────┘
                                                              │ MCP
                                                         your own AI
```

## Where things are

| Folder | Contains |
|---|---|
| `src/shared` | cube model, solver, patterns, lesson texts; used by page and server |
| `src/web` | the page (React, Tailwind) and the 3D cube (`cube3d`, three.js) |
| `src/chat` | the small cube shown inside an AI chat, built into one HTML file |
| `src/server` | relay and MCP tools (Hono) |

## Ideas that hold it together

- **Nothing is taught unchecked.** A pattern has a start, steps and a goal. It is replayed on the cube
  model before it is shown or saved. This holds for built-in patterns, your own and an AI's.
- **One small cube model.** A cube is a string of 54 stickers. The tests compare it with cubing.js,
  which is also used for scrambles. The 3D view only draws that state.
- **Faces, not colours.** Patterns refer to sides (top, front …). Colours and their names are added
  when shown, so every lesson works with every cube.
- **Two cubes.** Your own cube and the example cube are separate, so watching a lesson never changes
  yours.
- **No user data on the server.** It remembers a page's last cube in memory, until 30 minutes after
  the page goes away.

The reasons behind the two biggest choices are written down:
[our own renderer](adr/0001-own-renderer-cubingjs-for-logic.md) and
[a static page with an optional server](adr/0002-static-page-optional-relay.md). Unknown word? See the
[glossary](glossary.md).
