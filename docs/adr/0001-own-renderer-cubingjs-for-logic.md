# 0001 — Our own Three.js cube renderer; cubing.js only for cube logic

Status: accepted (2026-10-04)

## Context
The page must show the cube in the user's own colours, make non-focus pieces truly
see-through (skeleton mode), and let beginners turn layers by swiping a sticker, on phones too.
cubing.js is the obvious cube library and ships a 3D player (`<twisty-player>`). Checked
against cubing@0.63.8: face colours are hard-coded, piece masks are only solid colours or
invisible (no alpha), and in-view turning is tap-a-face only (PG3D view only, one direction on
touch). Almost all relevant options are "experimental" or deprecated.

## Decision
- **cubing.js** is the logic layer: alg parsing, kpuzzle state, scrambles, checks — in browser
  and Node.
- **Rendering and interaction are ours**: React Three Fiber / three.js, drawing cubing.js state.
- We don't start from scratch — we copy from MIT-licensed projects (notice kept in each file):
  - swipe-to-turn maths: pengfeiw/rubiks-cube (cross-check Aaron-Bird/rubiks-cube)
  - 2D paint net and beginner-stage solver framework: danimall/rubik-learning-app
  - facelet validation: min2phase.js (`verify`, MIT option)
  - KPattern → facelet table: cubing.js `convert.ts` (MPL-2.0, header kept)
  - CFOP data later: Darguima/FridrichTrainer `fridrich.json`
- GPL sources (cubing/algdb, Logiqx/cubing-algs, jquery.cube.threejs) and unlicensed repos
  (stewdio/Cuber-DEMO) are not copied.

## Amendment (2026-10-04, implementation)
Cube state is a small own 54-sticker model (`src/shared/cube`) built from the same geometry the
renderer uses, so the whole API stays synchronous. cubing.js (pinned 0.63.8) is kept for random
scrambles and as the **test oracle**: tests compare our model against cubing.js for every single
move and 100 random 25-move sequences. Validation is written fresh in the style of min2phase
`verify`; no third-party renderer or net code was copied in the end.

## Alternatives considered
- **`<twisty-player>` with hacks** (sprite textures, deprecated three.js object access) —
  fragile, breaks on upgrades, still no swipe-to-turn.
- **AnimCubeJS** — has colours and drag-to-turn but draws on a 2D canvas; no 3D orbit or
  translucency.
- **Fork a full renderer project** — none covers colours + translucency + swipe + touch, and
  the candidates are on old three.js versions.

## Consequences
- We own ~a few hundred lines of renderer/interaction code and the step-animation queue.
- The renderer never owns cube logic, so state bugs stay in one place (cubing.js) and the view
  can be replaced without touching patterns, verification or MCP.
- Upgrading cubing.js only touches the logic wrapper module.
