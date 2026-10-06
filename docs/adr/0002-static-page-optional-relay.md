# 0002 — Static page, no server storage; an optional relay connects AI and page

Status: accepted (2026-10-04)

## Context
Cube Coach has no login. Users keep their current cube, their own patterns and AI-made
patterns. An AI (Claude Code / Desktop) must be able to read the cube on an open page and push
a pattern to it via MCP. A personal project should need no maintenance: no database, no
backups, no migrations.

## Decision
- The page is a static build that works fully without any server; only the AI connection
  needs the relay. It can be served from free static hosting, the relay runs separately.
- All user data lives in the browser (localStorage), validated with zod; moving data between
  devices is done by export/import and share-by-URL.
- The server keeps only an in-memory relay: link code → currently open pages (SSE). Pages
  report their cube state while open; MCP tools act on a link code. Nothing is persisted.
- A link code is random per browser but editable, so several devices can share one.

## Alternatives considered
- **Server-side sessions in a database** — survives cleared browsers and syncs devices, but
  needs storage, cleanup and backups, and without login offers no real ownership anyway.
- **Accounts/login** — out of scope for a personal tool.

## Consequences
- Hosting cost is near zero: static files plus one tiny optional process; if the relay is down,
  only "Connect your AI" is unavailable.
- A server restart loses nothing; pages reconnect and report again.
- Clearing browser data deletes the user's patterns — the UI says so and offers export.
- MCP works while a page with that link code is open, or was within the last 30 minutes (a phone
  drops a background tab's connection while the user talks to the AI in another app): the AI
  reads the last reported cube, and what it sends is queued in memory (bounded) until the page
  reconnects. After that, "no page connected".
- Anyone who knows a link code can push to those pages; acceptable because codes are long and
  random and nothing is stored to read.
