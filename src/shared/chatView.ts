// What the in-chat cube (MCP App, rendered by Claude inside the conversation) shows.
// The server puts this into a tool result's structuredContent; the chat view renders it.
import type { Face, Facelets, PieceId } from './cube';

export const CHAT_VIEW_URI = 'ui://cube-coach/cube.html';

export interface ChatViewStep {
  title: string;
  moves: string;
  explain: string;
  focus?: PieceId[];
}

export interface ChatView {
  /** Cube to show (start of the steps, if any). URFDLB facelets. */
  facelets: Facelets;
  /** Sticker colour per face (CSS hex) and the user's colour names. */
  colours: Record<Face, string>;
  names: Partial<Record<Face, string>>;
  /** Plastic colour, e.g. '#111'. */
  body: string;
  /** A move sequence to play step by step from `facelets`. */
  title?: string;
  steps?: ChatViewStep[];
  /** Pieces to keep solid in see-through mode. */
  focus?: PieceId[];
  /** Short status line, e.g. "Green cross done · next: green corners". */
  caption?: string;
  /** Page language (en, de, sv) for the few labels. */
  lang?: string;
  /** Cube Coach page paired with this chat (opens on the user's device). */
  pageLink?: string;
}
