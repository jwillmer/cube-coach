// In-app back navigation. Each open "layer" (a mode other than Learn, the settings sheet, an
// open stage, the embedded player…) owns one browser history entry, so the phone's back button
// closes the top layer instead of leaving the page. Closing a layer from the UI removes its
// entry again, so history never piles up.
import { useEffect, useRef } from 'react';

interface Layer {
  id: number;
  close(): void;
}

const stack: Layer[] = [];
// Unique per page load, so entries left from before a reload never match a live layer.
let nextId = Date.now();
/** popstate events we caused ourselves (closing a layer from the UI) and must not act on. */
let ignore = 0;
let listening = false;
/** The layer a back press is closing, while we first skip stale entries (undefined: none). */
let closing: Layer | null | undefined;
let skipped = false;

/** An entry left behind by a layer that was closed from the UI while another sat on top of it. */
function stale(): boolean {
  const id = (window.history.state as { cubeLayer?: number } | null)?.cubeLayer;
  return id !== undefined && !stack.some((l) => l.id === id);
}

function listen() {
  if (listening) return;
  listening = true;
  window.addEventListener('popstate', () => {
    if (ignore > 0) {
      ignore--;
      if (stale()) {
        ignore++;
        window.history.back();
      }
      return;
    }
    if (closing === undefined) closing = stack.pop() ?? null;
    // Skip stale entries before closing (closing may push a new entry), so no back press is
    // ever spent on an entry that does nothing.
    if (stale()) {
      skipped = true;
      window.history.back();
      return;
    }
    const layer = closing;
    const leave = !layer && skipped;
    closing = undefined;
    skipped = false;
    if (layer) layer.close();
    else if (leave) window.history.back(); // nothing open: this back press leaves the page
  });
}

/**
 * While `open` is true, the browser's back button calls `onBack` (which should close the layer)
 * instead of leaving the page. Layers stack: the most recently opened one closes first.
 */
export function useBackLayer(open: boolean, onBack: () => void): void {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  const layerRef = useRef<Layer | null>(null);
  const pendingClose = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    listen();
    if (pendingClose.current !== null) {
      // Re-run right after a cleanup (StrictMode, dependency churn): the layer is still open.
      window.clearTimeout(pendingClose.current);
      pendingClose.current = null;
    } else if (!layerRef.current) {
      const layer: Layer = {
        id: nextId++,
        close: () => {
          layerRef.current = null;
          onBackRef.current();
        },
      };
      layerRef.current = layer;
      stack.push(layer);
      try {
        window.history.pushState({ ...(window.history.state ?? {}), cubeLayer: layer.id }, '');
      } catch {
        // history unavailable (sandboxed frame): back simply leaves the page
      }
    }
    return () => {
      // Closed from the UI (or unmounted): drop the layer and its history entry — deferred one
      // tick so an immediate re-open (StrictMode) keeps the same entry.
      pendingClose.current = window.setTimeout(() => {
        pendingClose.current = null;
        const layer = layerRef.current;
        if (!layer) return; // already closed by the back button
        layerRef.current = null;
        const i = stack.indexOf(layer);
        if (i < 0) return;
        const top = i === stack.length - 1;
        stack.splice(i, 1);
        if (top && (window.history.state as { cubeLayer?: number } | null)?.cubeLayer === layer.id) {
          ignore++;
          window.history.back();
        }
      }, 0);
    };
  }, [open]);
}
