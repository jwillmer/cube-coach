// In-memory relay: link code -> open pages (SSE subscribers) and their latest cube report.
// Nothing is persisted (docs/adr/0002). A restart loses nothing: pages reconnect and report again.
//
// Background pages: a phone suspends a background tab and drops its event stream within seconds,
// while the user talks to the AI in another app. So a link keeps its latest report for
// `idleTtlMs` (30 min) after its last page went away, and messages for it are queued (bounded,
// superseded ones collapsed) and delivered when a page connects again.
import { z } from 'zod';
import { type Face, FACES } from '@shared/cube';
import { FaceletsSchema, type Pattern, PieceIdSchema } from '@shared/patterns';

export const LINK_RE = /^[a-z0-9-]{6,32}$/;
export const isLinkCode = (s: unknown): s is string => typeof s === 'string' && LINK_RE.test(s);

const FaceSchema = z.enum(FACES as unknown as [Face, ...Face[]]);

export const ReportSchema = z.object({
  facelets: FaceletsSchema,
  colourNames: z.record(FaceSchema, z.string().max(40)),
  /** CSS colours per face, the cube body colour and the preset id. Optional (older pages omit them). */
  colours: z.record(FaceSchema, z.string().max(40)).optional(),
  body: z.string().max(40).optional(),
  preset: z.string().max(16).optional(),
  startFace: FaceSchema,
  lang: z.string().max(16),
  pattern: z.object({ id: z.string().max(200), name: z.string().max(200) }).nullable().optional(),
  /** Per browser tab; lets "most recently changed" win across devices. Optional. */
  clientId: z.string().max(64).optional(),
});
export type Report = z.infer<typeof ReportSchema>;

export type RelayMessage =
  | { type: 'state'; facelets: string }
  /** on 'mine': load it on the user's own cube (My cube mode) instead of the example cube. */
  | { type: 'pattern'; pattern: Pattern; on?: 'mine' }
  | { type: 'focus'; pieces: z.infer<typeof PieceIdSchema>[] }
  | {
      type: 'colours';
      preset?: 'standard' | 'japanese' | 'neon';
      colours?: Partial<Record<Face, string>>;
      names?: Partial<Record<Face, string>>;
      body?: string;
      startFace?: Face;
    };

export type Subscriber = (msg: RelayMessage) => void;

interface ClientReport {
  report: Report;
  changedAt: number;
}

interface Link {
  subscribers: Set<Subscriber>;
  clients: Map<string, ClientReport>;
  /** Last time a page was connected or reported (expiry runs from here). */
  lastSeen: number;
  /** Messages for the next page that connects, while none is connected. */
  queue: RelayMessage[];
}

export interface PushResult {
  /** Pages that got the message now. */
  pages: number;
  /** No page was connected: the message waits for the next one. */
  queued: boolean;
}

export interface RelayOptions {
  maxLinks?: number;
  /** Keep a link's report and queue this long after its last page went away (ms). Default 30 min. */
  idleTtlMs?: number;
  /** Messages kept per link while no page is connected. Default 20. */
  maxQueue?: number;
  maxSubscribersPerLink?: number;
  now?: () => number;
}

const MAX_CLIENTS_PER_LINK = 20;
const SERVER_CLIENT = '~relay';
export const DEFAULT_IDLE_TTL_MS = 30 * 60_000;

/** Colour scheme part of a report, for change detection (a colour change makes a device "latest"). */
const schemeKey = (r: Report) => JSON.stringify([r.colourNames, r.colours, r.body, r.preset, r.startFace]);

export class RelayFullError extends Error {}

export class Relay {
  private links = new Map<string, Link>();
  private readonly maxLinks: number;
  private readonly idleTtlMs: number;
  private readonly maxSubs: number;
  private readonly maxQueue: number;
  private readonly now: () => number;

  constructor(opts: RelayOptions = {}) {
    this.maxLinks = opts.maxLinks ?? 1000;
    this.idleTtlMs = opts.idleTtlMs ?? DEFAULT_IDLE_TTL_MS;
    this.maxSubs = opts.maxSubscribersPerLink ?? 20;
    this.maxQueue = opts.maxQueue ?? 20;
    this.now = opts.now ?? Date.now;
  }

  get size(): number {
    return this.links.size;
  }

  private expired(l: Link): boolean {
    return l.subscribers.size === 0 && l.lastSeen < this.now() - this.idleTtlMs;
  }

  /** The link if it is still alive (a page is open, or one was within the TTL). */
  private live(code: string): Link | undefined {
    const link = this.links.get(code);
    if (link && this.expired(link)) {
      this.links.delete(code);
      return undefined;
    }
    return link;
  }

  private getOrCreate(code: string): Link {
    let link = this.live(code);
    if (link) {
      // Map keeps insertion order: re-insert so the oldest-used link is first (LRU).
      this.links.delete(code);
      this.links.set(code, link);
      link.lastSeen = this.now();
      return link;
    }
    this.sweep();
    if (this.links.size >= this.maxLinks) {
      for (const [k, l] of this.links) {
        if (l.subscribers.size === 0) {
          this.links.delete(k);
          break;
        }
      }
      if (this.links.size >= this.maxLinks) throw new RelayFullError('Too many open links.');
    }
    link = { subscribers: new Set(), clients: new Map(), lastSeen: this.now(), queue: [] };
    this.links.set(code, link);
    return link;
  }

  /** Drop links that have no open page and have been idle longer than the TTL. */
  sweep(): void {
    for (const [k, l] of this.links) {
      if (this.expired(l)) this.links.delete(k);
    }
  }

  /** Register an open page. Returns an unsubscribe function. */
  subscribe(code: string, fn: Subscriber): () => void {
    const link = this.getOrCreate(code);
    if (link.subscribers.size >= this.maxSubs) throw new RelayFullError('Too many open pages for this link.');
    link.subscribers.add(fn);
    return () => {
      link.subscribers.delete(fn);
      link.lastSeen = this.now();
    };
  }

  /** Hand over (and clear) the messages queued while no page was connected, oldest first. */
  takeQueued(code: string): RelayMessage[] {
    const link = this.links.get(code);
    if (!link) return [];
    const q = link.queue;
    link.queue = [];
    return q;
  }

  connectedPages(code: string): number {
    return this.links.get(code)?.subscribers.size ?? 0;
  }

  /** ms since the last page of this link went away; 0 while a page is connected. */
  backgroundFor(code: string): number {
    const link = this.live(code);
    if (!link || link.subscribers.size > 0) return 0;
    return Math.max(0, this.now() - link.lastSeen);
  }

  report(code: string, report: Report): void {
    const link = this.getOrCreate(code);
    link.lastSeen = this.now();
    const id = report.clientId ?? 'anonymous';
    const prev = link.clients.get(id);
    const changed =
      !prev ||
      prev.report.facelets !== report.facelets ||
      (prev.report.pattern?.id ?? null) !== (report.pattern?.id ?? null) ||
      schemeKey(prev.report) !== schemeKey(report);
    const changedAt = changed ? this.now() : prev.changedAt;
    link.clients.delete(id);
    link.clients.set(id, { report, changedAt });
    while (link.clients.size > MAX_CLIENTS_PER_LINK) {
      const oldest = link.clients.keys().next().value as string;
      link.clients.delete(oldest);
    }
  }

  /** The most recently changed report across all devices on this link. */
  latest(code: string): Report | null {
    const link = this.live(code);
    if (!link) return null;
    let best: ClientReport | null = null;
    for (const c of link.clients.values()) {
      if (!best || c.changedAt >= best.changedAt) best = c;
    }
    return best?.report ?? null;
  }

  /**
   * Remember a change the server just pushed (e.g. a new colour scheme) in the link's latest
   * report right away, so read tools see it before the page reports again.
   */
  patchLatest(code: string, patch: Partial<Report>): void {
    const link = this.live(code);
    const base = this.latest(code);
    if (!link || !base) return;
    link.clients.set(SERVER_CLIENT, { report: { ...base, ...patch, clientId: SERVER_CLIENT }, changedAt: this.now() });
  }

  /**
   * Send a message to every open page of the link. With no page open but a recent report, the
   * message is queued for the next page instead. An unknown or expired link gets nothing.
   */
  push(code: string, msg: RelayMessage): PushResult {
    const link = this.live(code);
    if (!link) return { pages: 0, queued: false };
    if (msg.type === 'state') {
      // Remember the pushed state right away so get_state is consistent before pages re-report.
      const base = this.latest(code);
      if (base) {
        link.clients.set(SERVER_CLIENT, {
          report: { ...base, facelets: msg.facelets, clientId: SERVER_CLIENT },
          changedAt: this.now(),
        });
      }
    }
    if (link.subscribers.size === 0) {
      if (link.clients.size === 0) return { pages: 0, queued: false };
      link.queue = enqueue(link.queue, msg, this.maxQueue);
      return { pages: 0, queued: true };
    }
    link.lastSeen = this.now();
    for (const fn of link.subscribers) {
      try {
        fn(msg);
      } catch {
        // a broken stream is cleaned up by its own close handler
      }
    }
    return { pages: link.subscribers.size, queued: false };
  }
}

type ColoursMsg = Extract<RelayMessage, { type: 'colours' }>;

/**
 * Add a message to a link's queue. A newer state or focus replaces the older one; a colour change
 * is merged into the last queued one when that gives the same result (a preset starts over; a
 * start-face turn already queued must stay before later changes). Patterns are all kept.
 * The oldest messages are dropped beyond `max`.
 */
export function enqueue(queue: RelayMessage[], msg: RelayMessage, max: number): RelayMessage[] {
  let q = queue;
  if (msg.type === 'state' || msg.type === 'focus') {
    q = q.filter((m) => m.type !== msg.type);
  } else if (msg.type === 'colours') {
    if (msg.preset) {
      q = q.filter((m) => m.type !== 'colours');
    } else {
      const at = q.findLastIndex((m) => m.type === 'colours');
      const prev = at >= 0 ? (q[at] as ColoursMsg) : undefined;
      if (prev && !prev.startFace) {
        const merged: ColoursMsg = { ...prev, ...msg };
        if (prev.colours || msg.colours) merged.colours = { ...prev.colours, ...msg.colours };
        if (prev.names || msg.names) merged.names = { ...prev.names, ...msg.names };
        q = [...q.slice(0, at), ...q.slice(at + 1)];
        msg = merged;
      }
    }
  }
  q = [...q, msg];
  return q.length > max ? q.slice(q.length - max) : q;
}
