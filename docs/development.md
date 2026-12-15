# Development

You need Node.js 22.12 or newer.

```sh
npm install
npm run dev       # page with live reload on http://localhost:5173
npm run server    # in a second terminal, only for the AI connection
```

To try it on a phone in the same network, run `npm run dev -- --host` and open the address it prints.

| Command | Does |
|---|---|
| `npm test` | run all tests |
| `npm run typecheck` | check types |
| `npm run build` | build the page (`dist/`) and the cube for AI chats (`dist-app/`) |
| `npm start` | serve the built page with the AI connection on port 8134 |

`cube3d-demo.html` on the dev server is a playground for the 3D cube alone.

Pushing to `main` tests, builds and publishes the app and these docs (`.github/workflows/pages.yml`).
Pull requests are tested and built, not published.

## Add a pattern

Add it to `src/shared/patterns/builtin.ts`: setup moves, a goal and steps. Put its texts into
`src/shared/content/en.json`, `de.json` and `sv.json`. The tests replay every pattern and fail if it
misses its goal. Keep to [the six algorithms](method.md), so beginners have little to remember.

## Add a language

1. Copy `src/web/i18n/en/` and `src/shared/content/en.json` to your language code and translate them.
   Keep placeholders such as `{start}` and `{{count}}`.
2. Register it in `src/web/i18n/index.ts`, in the list at the top of `src/web/i18n/parity.test.ts` and,
   for AI lessons, in `src/server/tools.ts`.
3. Run `npm test`. It reports missing texts.

## Good to know

- Write for someone who has never solved a cube: short words, and explain each move.
- Check changes on a phone-sized screen (about 412 × 750).
- `cubing` is pinned to an exact version because parts of it are still experimental.
