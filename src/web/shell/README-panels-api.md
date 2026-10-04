# Shell API for panels (v0.2)

## Move bar: `useMoveBar()`

```ts
import { useMoveBar } from '../shell/moveBar';

const { visible, request } = useMoveBar();
request(true);   // show move bar + undo/redo (and keyboard turns/undo) on the cube stage
request(false);  // hide it again
visible;         // is it shown right now (My cube mode always shows it)
```

- Use it for "Try it yourself" in Learn, e.g.
  `useEffect(() => { request(active); return () => request(false); }, [active, request]);`
  Depend on `request` (stable within a mode), not on the whole object.
- A request belongs to the mode it was made in: switching mode drops it automatically.
- In My cube the bar always shows; `request()` changes nothing there.
- Keyboard turn keys and Ctrl+Z/Y only work while the bar is visible. Player keys
  (Space, ←/→, Alt+←/→) work whenever a pattern is loaded.

## Back button: `useBackLayer(open, onBack)`

```ts
import { useBackLayer } from '../shell/backNav';

useBackLayer(openStage !== null, () => setOpenStage(null));
```

- While `open` is true the layer owns one browser history entry: the phone/browser back button
  calls `onBack` (close the layer) instead of leaving the page. Layers stack; the most recent
  closes first.
- Closing the layer from the UI (set `open` false, or unmount) removes its entry, so history
  doesn't pile up. Don't call `history` yourself.
- Use it for every sub-view: an open stage in Learn, the embedded player, "All patterns" ↔
  player in Patterns, etc. The shell already uses it for mode switches (any mode other than
  Learn is a layer whose back returns to Learn) and for the settings sheet.

## Other shell requests

- `showTab(x)` (the `cube:show-tab` window event, `panels/shared.tsx`) still works:
  `'learn' | 'patterns' | 'mycube'` switch mode; `'colours' | 'legend' | 'mine' | 'connect'`
  open the settings sheet on that section; legacy `'setup'` → My cube; legacy `'player'` is
  ignored (the panel that loaded the pattern shows its own player).

## useCube() v0.2

Implements `CubeApiV2` from `src/web/state/types.ts` (mode, setMode, target, setTarget, mine,
example, `loadPattern(p, { on, preTurn })`, viewLocked, viewPreset). Extras:

- `playerTarget: 'example' | 'mine' | null` — the cube the loaded pattern plays on. The player
  stays bound to it when the user switches `target`; player controls keep acting on that cube
  (without animation while it is off screen). `detached` compares against that cube.
- `setCube(target, facelets)` — replace one cube instantly (clears its undo history).
- `focus` only uses the pattern's focus while `playerTarget === target`.
