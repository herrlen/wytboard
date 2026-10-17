import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { TECH_LIMITS } from "./limits.js";
import { boardRoleSchema } from "./roles.js";

/**
 * Sync-Ticket (KONZEPT §4.5): kurzlebige, signierte Zugangsberechtigung für den Sync-Server.
 * Format wie ein JWT mit HS256 (header.payload.signatur, base64url) – bewusst ohne Bibliothek,
 * die Prüfung ist überschaubar und hier vollständig getestet. Nur serverseitig importieren
 * (`@wytboard/shared/ticket`), nie im Browser.
 */
export const ticketPayloadSchema = z.object({
  boardId: z.uuid(),
  workspaceId: z.uuid(),
  role: boardRoleSchema,
  /** Nutzer-ID oder `guest:<zufall>` für Gäste über Share-Links */
  sub: z.string().min(1).max(128),
  /** Anzeigename für Cursor und Avatare */
  name: z.string().max(80),
  /** Share-Link, über den der Zugang kam (für spätere Widerrufsprüfung) */
  shareLinkId: z.uuid().optional(),
  /** Ablauf in Sekunden seit 1970 */
  exp: z.number().int(),
  /** Zufällige Kennung – der Sync-Server nimmt jedes Ticket nur einmal an */
  jti: z.string().min(16).max(64).optional(),
});
export type TicketPayload = z.infer<typeof ticketPayloadSchema>;

const HEADER = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");

function sign(data: string, secret: string): Buffer {
  return createHmac("sha256", secret).update(data).digest();
}

export function signTicket(
  payload: Omit<TicketPayload, "exp" | "jti">,
  secret: string,
  now = Date.now(),
): string {
  const full: TicketPayload = {
    ...payload,
    exp: Math.floor(now / 1000) + TECH_LIMITS.syncTicketTtlSeconds,
    jti: randomBytes(16).toString("base64url"),
  };
  const body = Buffer.from(JSON.stringify(full)).toString("base64url");
  const data = `${HEADER}.${body}`;
  return `${data}.${sign(data, secret).toString("base64url")}`;
}

/** Prüft Signatur, Ablauf und Aufbau. Liefert null bei jedem Fehler – ohne Details nach außen. */
export function verifyTicket(
  token: string,
  secret: string,
  now = Date.now(),
): TicketPayload | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts as [string, string, string];
  if (header !== HEADER) return null;
  const expected = sign(`${header}.${body}`, secret);
  const given = Buffer.from(signature, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const parsed = ticketPayloadSchema.safeParse(
      JSON.parse(Buffer.from(body, "base64url").toString("utf8")),
    );
    if (!parsed.success || parsed.data.exp * 1000 < now) return null;
    return parsed.data;
  } catch {
    return null;
  }
}
