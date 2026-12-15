// Page side of the relay (docs/adr/0002): keeps an SSE connection to /relay/<link>/events,
// reports the cube to the server and applies what the AI sends. Call useRelay() once inside the
// providers (App); other components read the status with useRelayStatus().
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { isFaceletString, isPieceId, validate, type PieceId } from '@shared/cube';
import { PatternSchema, verifyPattern } from '@shared/patterns';
import { useCube } from '../state/cube';
import { usePatterns } from '../state/patterns';
import { schemeFromPatch, useSettings } from '../state/settings';
import type { SettingsApi } from '../state/types';

export type RelayStatus = 'off' | 'connecting' | 'connected' | 'unavailable';

/** False in a build for static hosting: there is no server to connect to, so don't try. */
export const RELAY_ENABLED = import.meta.env.VITE_RELAY !== 'off';

export const LINK_CODE_RE = /^[a-z0-9-]{6,32}$/;
export const isValidLinkCode = (s: string) => LINK_CODE_RE.test(s);

// ---- tiny status store shared by all components ----
let status: RelayStatus = RELAY_ENABLED ? 'off' : 'unavailable';
const listeners = new Set<() => void>();
function setStatus(s: RelayStatus) {
  if (s === status) return;
  status = s;
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export function useRelayStatus(): RelayStatus {
  return useSyncExternalStore(subscribe, () => status, () => 'off');
}

const clientId = (() => {
  try {
    return crypto.randomUUID();
  } catch {
    return Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
})();

/** Failed attempts (never connected) before the UI says the relay is unavailable. */
const UNAVAILABLE_AFTER = 3;
const MAX_BACKOFF_MS = 30_000;
/** Wait this long after (re)connecting before reporting, so queued messages are applied first. */
const REPORT_AFTER_CONNECT_MS = 400;
const MAX_INBOX = 50;

export function useRelay(): { status: RelayStatus } {
  const settingsApi = useSettings();
  const { settings } = settingsApi;
  const cube = useCube();
  const patterns = usePatterns();
  const { i18n } = useTranslation();
  const link = settings.linkCode;

  // Latest APIs for the long-lived EventSource handlers.
  const cubeRef = useRef(cube);
  cubeRef.current = cube;
  const patternsRef = useRef(patterns);
  patternsRef.current = patterns;
  const settingsRef = useRef(settingsApi);
  settingsRef.current = settingsApi;

  const pattern = cube.player.pattern;
  const report = {
    facelets: cube.mine, // the AI always works on the user's own cube
    colourNames: Object.fromEntries(
      Object.entries(settings.scheme.names).map(([face, name]) => [face, name.slice(0, 40)]),
    ),
    colours: settings.scheme.colours,
    body: settings.scheme.body,
    preset: settings.scheme.preset,
    startFace: settings.scheme.startFace,
    lang: i18n.language || 'en',
    pattern: pattern ? { id: pattern.id, name: pattern.name } : null,
    clientId,
  };
  const reportJson = JSON.stringify(report);
  const reportRef = useRef(reportJson);
  reportRef.current = reportJson;

  const connectedRef = useRef(false);

  // Incoming messages are applied one per render, so each sees the state the previous one made
  // (a burst arrives right after reconnecting: what the AI sent while the page was hidden).
  const inboxRef = useRef<unknown[]>([]);
  const [inboxTick, setInboxTick] = useState(0);
  useEffect(() => {
    const msg = inboxRef.current.shift();
    if (msg === undefined) return;
    handleMessage(msg, cubeRef.current, patternsRef.current, settingsRef.current);
    if (inboxRef.current.length) setInboxTick((t) => t + 1);
  }, [inboxTick]);

  // Connection with reconnect + backoff.
  useEffect(() => {
    if (!RELAY_ENABLED) return;
    if (!isValidLinkCode(link)) {
      setStatus('off');
      return;
    }
    let es: EventSource | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    let stopped = false;

    const send = () => {
      void fetch(`/relay/${link}/report`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: reportRef.current,
        keepalive: true,
      }).catch(() => {});
    };

    const onMessage = (ev: MessageEvent<string>) => {
      let msg: unknown;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (inboxRef.current.length >= MAX_INBOX) inboxRef.current.shift();
      inboxRef.current.push(msg);
      setInboxTick((t) => t + 1);
    };

    let reportTimer: ReturnType<typeof setTimeout> | undefined;
    const connect = () => {
      if (stopped) return;
      clearTimeout(timer);
      if (failures === 0) setStatus('connecting');
      es = new EventSource(`/relay/${link}/events`);
      es.onopen = () => {
        failures = 0;
        connectedRef.current = true;
        setStatus('connected');
        // The server may have restarted, or the page was in the background: tell it our cube
        // again, once what was queued for us has been applied.
        clearTimeout(reportTimer);
        reportTimer = setTimeout(send, REPORT_AFTER_CONNECT_MS);
      };
      es.onmessage = onMessage;
      es.onerror = () => {
        es?.close();
        es = null;
        connectedRef.current = false;
        failures++;
        setStatus(failures >= UNAVAILABLE_AFTER ? 'unavailable' : 'connecting');
        const delay = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** Math.min(failures - 1, 5));
        timer = setTimeout(connect, delay);
      };
    };
    connect();

    // A phone drops the connection of a background tab, sometimes without the page noticing.
    // When the page comes back, open a fresh connection at once instead of waiting for the
    // backoff or a stream that silently died.
    const reconnectNow = () => {
      if (stopped || document.visibilityState === 'hidden') return;
      es?.close();
      es = null;
      connectedRef.current = false;
      failures = 0;
      connect();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') reconnectNow();
    };
    const onPageShow = (ev: PageTransitionEvent) => {
      if (ev.persisted) reconnectNow(); // restored from the back/forward cache
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('online', reconnectNow);

    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('online', reconnectNow);
      clearTimeout(reportTimer);
      clearTimeout(timer);
      es?.close();
      connectedRef.current = false;
      setStatus('off');
    };
  }, [link]);

  // Report changes, debounced.
  useEffect(() => {
    if (!isValidLinkCode(link) || !connectedRef.current) return;
    const t = setTimeout(() => {
      void fetch(`/relay/${link}/report`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: reportJson,
      }).catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [link, reportJson]);

  return { status: useRelayStatus() };
}

type CubeLike = ReturnType<typeof useCube>;
type PatternsLike = ReturnType<typeof usePatterns>;

/** Apply one server message to the page. Invalid messages are ignored. */
export function handleMessage(msg: unknown, cube: CubeLike, patterns: PatternsLike, settings?: SettingsApi): void {
  if (!msg || typeof msg !== 'object') return;
  const m = msg as { type?: string; facelets?: unknown; pattern?: unknown; pieces?: unknown };
  switch (m.type) {
    case 'state': {
      if (typeof m.facelets !== 'string' || !isFaceletString(m.facelets) || !validate(m.facelets).ok) return;
      // The AI sends the user's own cube: it replaces "My cube" and shows it.
      if (cube.playerTarget === 'mine') cube.clearPattern();
      cube.setCube('mine', m.facelets);
      cube.setMode('mycube');
      return;
    }
    case 'pattern': {
      const parsed = PatternSchema.safeParse(m.pattern);
      if (!parsed.success || parsed.data.source !== 'ai') return;
      const v = verifyPattern(parsed.data);
      if (!v.ok) {
        console.warn('Cube Coach: ignored an AI pattern that does not verify:', v.message);
        return;
      }
      patterns.save(parsed.data);
      // A solution of the user's own cube (teach_solution): play it on My cube — if My cube is
      // still the position it starts from; otherwise show it on the example cube like any other.
      if ((m as { on?: unknown }).on === 'mine' && parsed.data.start === cube.mine) {
        cube.setMode('mycube');
        cube.loadPattern(parsed.data, { on: 'mine' });
        return;
      }
      // Show what the AI sent: Patterns mode, on the example cube.
      cube.setMode('patterns');
      cube.setTarget('example');
      cube.loadPattern(parsed.data, { on: 'example' });
      return;
    }
    case 'colours': {
      // The AI matched the colours to the user's real cube: saved like a change in the Colours panel.
      if (!settings) return;
      const scheme = schemeFromPatch(settings.settings.scheme, m as Record<string, unknown>);
      if (scheme) settings.update({ scheme });
      return;
    }
    case 'focus': {
      if (!Array.isArray(m.pieces)) return;
      const want = new Set(m.pieces.filter((p): p is PieceId => typeof p === 'string' && isPieceId(p)));
      const have = new Set(cube.pinned);
      for (const p of have) if (!want.has(p)) cube.togglePin(p);
      for (const p of want) if (!have.has(p)) cube.togglePin(p);
      if (want.size > 0) cube.setSkeleton(true);
      return;
    }
  }
}
