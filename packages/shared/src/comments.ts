import { z } from "zod";
import { TECH_LIMITS } from "./limits.js";

/**
 * Kommentare (Sprint 5b): Schemas für Client und Server (Regel 2). Erwähnungen stehen im Text als
 * `@[Name](nutzerId)` – der Name ist nur Anzeige, maßgeblich ist die ID.
 */
export const commentBodySchema = z.string().trim().min(1).max(TECH_LIMITS.commentMaxLength);

const coord = z.number().finite().min(-1e7).max(1e7);

export const createCommentSchema = z.object({
  /** Antwort auf diesen Thread; fehlt = neuer Thread */
  threadId: z.uuid().optional(),
  shapeId: z.string().min(1).max(64).optional(),
  x: coord,
  y: coord,
  body: commentBodySchema,
});
export type CreateCommentInput = z.infer<typeof createCommentSchema>;

export const updateCommentSchema = z.object({ id: z.uuid(), body: commentBodySchema });
export const commentIdSchema = z.object({ id: z.uuid() });
export const resolveCommentSchema = z.object({ id: z.uuid(), resolved: z.boolean() });

/** Kommentar, wie ihn der Browser bekommt – ohne E-Mail-Adressen (DSGVO). */
export interface CommentView {
  id: string;
  threadId: string | null;
  shapeId: string | null;
  x: number;
  y: number;
  body: string;
  authorName: string;
  /** Mitglied oder Gast (für die Anzeige) */
  guest: boolean;
  /** Von der anfragenden Person geschrieben (bearbeiten/löschen) */
  mine: boolean;
  resolvedAt: string | null;
  createdAt: string;
  editedAt: string | null;
}

const MENTION = /@\[([^\]\n]{1,80})\]\(([A-Za-z0-9_-]{1,64})\)/g;

/** Erwähnte Nutzer-IDs (ohne Doppelte, höchstens `mentionsPerComment`). */
export function parseMentions(body: string): string[] {
  const ids = new Set<string>();
  for (const match of body.matchAll(MENTION)) {
    if (match[2]) ids.add(match[2]);
    if (ids.size >= TECH_LIMITS.mentionsPerComment) break;
  }
  return [...ids];
}

/** Text zum Anzeigen: aus `@[Name](id)` wird `@Name`. */
export function mentionText(body: string): string {
  return body.replace(MENTION, (_m, name: string) => `@${name}`);
}

/** Teile für die Anzeige: Text und Erwähnungen getrennt (ohne HTML). */
export function mentionParts(body: string): { text: string; mention?: string }[] {
  const parts: { text: string; mention?: string }[] = [];
  let last = 0;
  for (const match of body.matchAll(MENTION)) {
    if (match.index > last) parts.push({ text: body.slice(last, match.index) });
    parts.push({ text: `@${match[1]}`, mention: match[2] });
    last = match.index + match[0].length;
  }
  if (last < body.length) parts.push({ text: body.slice(last) });
  return parts;
}
