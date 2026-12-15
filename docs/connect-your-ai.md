# Connect your AI

Cube Coach has no AI of its own, and you don't need one. But you can connect an assistant you already
use, such as Claude. It can then look at your cube, explain the next step and put a solution on your
page to play.

You need a copy of Cube Coach that runs with its server. The public page on GitHub Pages can't do
this; see [Self-hosting](self-hosting.md).

## Set it up

1. In the app, open **Settings → Connect your AI** and copy **your AI address**. It looks like
   `https://cube.example.com/mcp?link=your-code`.
2. Add it to your AI:
   - **Claude (web or desktop):** Settings → Connectors → Add custom connector, then paste the
     address. It must be a public `https://` address. It then works in the phone app too.
   - **Claude Code:** `claude mcp add --transport http cube-coach "<your AI address>"`
   - **Others:** any app that supports MCP over HTTP.
3. Start a new chat, for example: "Look at my cube and teach me the next step."

## Things to ask

- Send photos of your cube and write "Create this cube for me". Two photos from opposite corners show
  all six sides.
- "How do I get this corner to the other side?"
- "Solve my cube with me, step by step."

The moves appear on your page, saved under **Patterns → AI**. In Claude, the cube can also appear
right in the chat.

## Why you can trust the moves

AIs are bad at inventing cube moves. So every lesson is replayed on a simulated cube before it is
shown. If the moves don't do what they should, the AI gets an error instead.

## The link code

The code in the address connects your AI to your page. Use the same code on your phone and computer to
see lessons on both. Anyone who knows it can send things to your page and see your cube, so don't post
it; **New random code** replaces it.

On a phone, the page may sleep while you are in the chat. Lessons wait and appear when you come back,
for up to 30 minutes.

## Tools

| Tool | Does |
|---|---|
| `get_state` | read the cube, its colours and the next stage |
| `set_cube_from_photo` | set the cube from photos: sides in any rotation, unseen stickers filled in |
| `set_cube`, `set_state` | set the cube from colour names, or from a position or scramble |
| `set_colours` | match the page to the real cube's colours |
| `teach_solution` | solve the cube and put the solution on the page |
| `show_moves`, `publish_pattern` | show moves, or a complete lesson, on the page |
| `solve_beginner`, `find_pattern`, `verify` | find and check moves |
| `apply_moves`, `set_focus` | turn the cube, highlight pieces |
