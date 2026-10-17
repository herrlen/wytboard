import { z } from "zod";
import { TECH_LIMITS } from "./limits.js";
import { canEditBoard, hasBoardRole, type BoardRole } from "./roles.js";

/**
 * Sitzungskanal (Sprint 5a): Workshop-Zustand neben dem Yjs-Dokument – Sperre, Timer, Voting,
 * Präsentation, dazu flüchtige Ereignisse („Alle zu mir“, Reaktionen). Der Client schickt
 * Befehle, der Sync-Server prüft Rolle und Limits, hält den Zustand je Raum und verteilt ihn.
 * Beide Seiten prüfen mit diesen Schemas (Regel 2).
 */

/** Feste Auswahl, damit niemand beliebigen Text über Reaktionen verteilen kann */
export const REACTION_EMOJIS = ["👍", "❤️", "😂", "🎉", "🤔", "👏"] as const;
export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

/** Formtypen, auf die abgestimmt werden kann */
export const VOTABLE_TYPES = ["sticky", "rect", "ellipse", "diamond", "text", "image"] as const;

const shapeId = z.string().min(1).max(64);
const point = z.object({ x: z.number().finite(), y: z.number().finite() });
const view = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  z: z.number().finite().positive(),
});
const durationMs = z.number().int().min(1000).max(TECH_LIMITS.timerMaxMs);

export const sessionCommandSchema = z.discriminatedUnion("t", [
  z.object({ t: z.literal("lock"), locked: z.boolean() }),
  z.object({ t: z.literal("summon"), view }),
  z.object({ t: z.literal("timer.start"), durationMs }),
  z.object({ t: z.literal("timer.pause") }),
  z.object({ t: z.literal("timer.resume") }),
  z.object({ t: z.literal("timer.stop") }),
  z.object({
    t: z.literal("timer.add"),
    ms: z.number().int().min(-TECH_LIMITS.timerMaxMs).max(TECH_LIMITS.timerMaxMs),
  }),
  z.object({
    t: z.literal("vote.start"),
    votesPerPerson: z.number().int().min(1).max(TECH_LIMITS.voteMaxPerPerson),
    /** Nur diese Formen (Auswahl beim Start); fehlt = alle abstimmbaren Formen */
    scope: z.array(shapeId).min(1).max(TECH_LIMITS.voteMaxScopeShapes).optional(),
    durationMs: durationMs.optional(),
  }),
  z.object({ t: z.literal("vote.cast"), shapeId, delta: z.union([z.literal(1), z.literal(-1)]) }),
  z.object({ t: z.literal("vote.end") }),
  z.object({ t: z.literal("vote.clear") }),
  z.object({ t: z.literal("reaction"), emoji: z.enum(REACTION_EMOJIS), at: point }),
  /** Kommentare geändert (Inhalt kommt über die API) – die anderen laden neu */
  z.object({ t: z.literal("comments.changed") }),
  /** Version wiederhergestellt (Hinweis an alle) */
  z.object({ t: z.literal("restored"), at: z.string().max(40) }),
  /** frameId null = Präsentation beendet; clientId = Awareness-ID zum Mitschauen */
  z.object({
    t: z.literal("present"),
    frameId: shapeId.nullable(),
    clientId: z.number().int().nonnegative(),
  }),
]);
export type SessionCommand = z.infer<typeof sessionCommandSchema>;

const timerSchema = z.object({
  durationMs: z.number().int(),
  /** Ende in Serverzeit (ms), solange der Timer läuft */
  endsAt: z.number().nullable(),
  /** Restzeit, solange der Timer pausiert */
  pausedRemainingMs: z.number().nullable(),
  by: z.string(),
});
export type TimerState = z.infer<typeof timerSchema>;

const votingSchema = z.object({
  id: z.number().int(),
  status: z.enum(["open", "closed"]),
  votesPerPerson: z.number().int(),
  scope: z.array(shapeId).nullable(),
  endsAt: z.number().nullable(),
  by: z.string(),
  /** Anzahl Personen, die mindestens einen Punkt vergeben haben */
  voters: z.number().int(),
  /** Gesamtpunkte je Form – erst nach dem Beenden sichtbar (anonym während des Votings) */
  totals: z.record(z.string(), z.number().int()).nullable(),
});
export type VotingState = z.infer<typeof votingSchema>;

export const sessionStateSchema = z.object({
  locked: z.boolean(),
  timer: timerSchema.nullable(),
  voting: votingSchema.nullable(),
  presenter: z
    .object({ name: z.string(), clientId: z.number().int(), frameId: shapeId })
    .nullable(),
});
export type SessionState = z.infer<typeof sessionStateSchema>;

export const sessionEventSchema = z.discriminatedUnion("t", [
  z.object({ t: z.literal("summon"), view, by: z.string() }),
  z.object({ t: z.literal("reaction"), emoji: z.enum(REACTION_EMOJIS), at: point, by: z.string() }),
  z.object({ t: z.literal("comments.changed") }),
  z.object({ t: z.literal("restored"), at: z.string(), by: z.string() }),
]);
export type SessionEvent = z.infer<typeof sessionEventSchema>;

/** Nachrichten vom Server an den Client */
export const sessionServerMessageSchema = z.discriminatedUnion("t", [
  z.object({
    t: z.literal("state"),
    /** Serverzeit beim Senden – der Client gleicht damit seine Uhr ab */
    serverNow: z.number(),
    state: sessionStateSchema,
    /** Eigene Punkte im laufenden Voting (je Form) */
    myVotes: z.record(z.string(), z.number().int()),
  }),
  z.object({ t: z.literal("event"), event: sessionEventSchema }),
]);
export type SessionServerMessage = z.infer<typeof sessionServerMessageSchema>;

export const EMPTY_SESSION: SessionState = {
  locked: false,
  timer: null,
  voting: null,
  presenter: null,
};

/** Wer darf welchen Befehl? Sperren nur Owner, Moderieren ab Editor, Abstimmen und Reagieren alle. */
export function canSendSessionCommand(role: BoardRole, command: SessionCommand["t"]): boolean {
  switch (command) {
    case "lock":
      return role === "owner";
    case "vote.cast":
    case "reaction":
      return true;
    case "comments.changed":
      return hasBoardRole(role, "commenter");
    default:
      return canEditBoard(role);
  }
}

/** Darf diese Rolle das Dokument ändern? Ein gesperrtes Board darf nur noch der Owner ändern. */
export function canEditWhileLocked(role: BoardRole, locked: boolean): boolean {
  return canEditBoard(role) && (!locked || role === "owner");
}

/** Board-Aktionen im Dashboard: bearbeiten (umbenennen, verschieben, wiederherstellen) oder löschen */
export type DashboardBoardAction = "edit" | "delete";

/**
 * Darf diese Person ein Board im Dashboard ändern? Bearbeiten braucht dieselben Rechte wie das
 * Board selbst (ab Editor, gesperrt nur der Owner). In den Papierkorb legen und endgültig löschen
 * darf nur der Board-Owner (Workspace-Owner und -Admins sind das immer) oder wer das Board
 * angelegt hat – solange er es noch bearbeiten darf.
 */
export function canManageBoard(
  role: BoardRole,
  locked: boolean,
  isCreator: boolean,
  action: DashboardBoardAction,
): boolean {
  if (!canEditWhileLocked(role, locked)) return false;
  return action === "edit" || role === "owner" || isCreator;
}

/** Restzeit eines Timers in ms (nie negativ); `offset` = Serverzeit − Clientzeit. */
export function timerRemaining(timer: TimerState, now: number, offset = 0): number {
  if (timer.endsAt === null) return Math.max(0, timer.pausedRemainingMs ?? 0);
  return Math.max(0, timer.endsAt - (now + offset));
}
