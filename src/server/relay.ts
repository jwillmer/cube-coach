// In-memory relay: link code -> open pages (SSE subscribers) and their latest cube report.
// Nothing is persisted (docs/adr/0002). A restart loses nothing: pages reconnect and report again.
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
  | { type: 'pattern'; pattern: Pattern }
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
  lastSeen: number;
}

export interface RelayOptions {
  maxLinks?: number;
  /** Drop links that have had no open page for this long (ms). */
  idleTtlMs?: number;
  maxSubscribersPerLink?: number;
  now?: () => number;
}

const MAX_CLIENTS_PER_LINK = 20;
const SERVER_CLIENT = '~relay';

/** Colour scheme part of a report, for change detection (a colour change makes a device "latest"). */
const schemeKey = (r: Report) => JSON.stringify([r.colourNames, r.colours, r.body, r.preset, r.startFace]);

export class RelayFullError extends Error {}

export class Relay {
  private links = new Map<string, Link>();
  private readonly maxLinks: number;
  private readonly idleTtlMs: number;
  private readonly maxSubs: number;
  private readonly now: () => number;

  constructor(opts: RelayOptions = {}) {
    this.maxLinks = opts.maxLinks ?? 1000;
    this.idleTtlMs = opts.idleTtlMs ?? 10 * 60_000;
    this.maxSubs = opts.maxSubscribersPerLink ?? 20;
    this.now = opts.now ?? Date.now;
  }

  get size(): number {
    return this.links.size;
  }

  private getOrCreate(code: string): Link {
    let link = this.links.get(code);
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
    link = { subscribers: new Set(), clients: new Map(), lastSeen: this.now() };
    this.links.set(code, link);
    return link;
  }

  /** Drop links that have no open page and have been idle longer than the TTL. */
  sweep(): void {
    const cutoff = this.now() - this.idleTtlMs;
    for (const [k, l] of this.links) {
      if (l.subscribers.size === 0 && l.lastSeen < cutoff) this.links.delete(k);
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

  connectedPages(code: string): number {
    return this.links.get(code)?.subscribers.size ?? 0;
  }

  report(code: string, report: Report): void {
    const link = this.getOrCreate(code);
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
    const link = this.links.get(code);
    if (!link) return null;
    let best: ClientReport | null = null;
    for (const c of link.clients.values()) {
      if (!best || c.changedAt >= best.changedAt) best = c;
    }
    return best?.report ?? null;
  }

  /** Send a message to every open page of the link. Returns how many pages got it. */
  push(code: string, msg: RelayMessage): number {
    const link = this.links.get(code);
    if (!link) return 0;
    link.lastSeen = this.now();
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
    for (const fn of link.subscribers) {
      try {
        fn(msg);
      } catch {
        // a broken stream is cleaned up by its own close handler
      }
    }
    return link.subscribers.size;
  }
}
