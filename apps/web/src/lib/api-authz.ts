import { cookies } from "next/headers";
import {
  findBoardWorkspace,
  findMembership,
  findShareLink,
  getBoard,
  getBoardMemberRole,
} from "@wytboard/db";
import {
  canEditBoard,
  effectiveBoardRole,
  uuidSchema,
  type BoardRole,
  type WorkspaceRole,
} from "@wytboard/shared";
import { db } from "./db";
import { env } from "./env";
import { GUEST_COOKIE, verifyGuestId } from "./guest-id";
import { getSession, hasPassword } from "./session";
import { isWellFormedShareToken } from "./share-links";
import { hashToken } from "./tokens";

/** Cookie mit dem Share-Token eines Gasts (für Bilder und das erste Laden des Boards). */
export const SHARE_COOKIE = "wyt_share";

type Denied = { ok: false; response: Response };

export function jsonError(status: number, error: string): Response {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * Rechteprüfung für API-Routen (wie requireMember/requireBoard, aber mit Status statt Redirect).
 * Nicht-Mitglieder bekommen 404 – sie sollen nicht erfahren, ob es etwas gibt.
 */
export async function workspaceAccess(workspaceId: string | null) {
  const session = await getSession();
  if (!session) return { ok: false, response: jsonError(401, "unauthorized") } as Denied;
  // Ohne Passwort erst „Passwort festlegen“ – auch die API ist bis dahin zu.
  if (!(await hasPassword(session.user.id)))
    return { ok: false, response: jsonError(403, "password_required") } as Denied;
  if (!workspaceId) return { ok: false, response: jsonError(404, "not_found") } as Denied;
  const membership = await findMembership(db, { workspaceId }, session.user.id);
  if (!membership) return { ok: false, response: jsonError(404, "not_found") } as Denied;
  // Vom Betreiber gesperrt (ADR-003): Mitglieder erfahren es, alles andere bleibt zu.
  if (membership.workspace.lockedAt)
    return { ok: false, response: jsonError(403, "workspace_locked") } as Denied;
  const role: WorkspaceRole = membership.role;
  return { ok: true as const, user: session.user, workspace: membership.workspace, role };
}

/** Board-Zugriff: Mitglied im Workspace des Boards, Board nicht im Papierkorb. */
/**
 * Zugriff auf ein Board für Workspace-Mitglieder. Eigene Vorlagen (`isTemplate`) gelten als nicht
 * vorhanden – sie werden nur kopiert, nie direkt geöffnet (außer z. B. ihr Vorschaubild).
 */
export async function boardAccess(boardId: string, options: { allowTemplate?: boolean } = {}) {
  if (!uuidSchema.safeParse(boardId).success) {
    return { ok: false, response: jsonError(404, "not_found") } as Denied;
  }
  const ctx = await workspaceAccess(await findBoardWorkspace(db, boardId));
  if (!ctx.ok) return ctx;
  const board = await getBoard(db, ctx.workspace.id, boardId);
  if (!board || board.deletedAt || (board.isTemplate && !options.allowTemplate))
    return { ok: false, response: jsonError(404, "not_found") } as Denied;
  const boardRole: BoardRole = effectiveBoardRole(
    ctx.role,
    await getBoardMemberRole(db, ctx.workspace.id, board.id, ctx.user.id),
  );
  return { ...ctx, board, boardRole, canEdit: canEditBoard(boardRole) };
}

/** Share-Link zum Token (aktiv, Board nicht im Papierkorb) oder null. */
export async function shareLinkFor(token: string | null | undefined) {
  if (!token || token.length > 200 || !isWellFormedShareToken(token)) return null;
  return findShareLink(db, hashToken(token));
}

/** Vom Server vergebene Gast-Kennung aus dem signierten Cookie (siehe guest-id.ts) oder null. */
export async function guestIdFromCookie(): Promise<string | null> {
  return verifyGuestId((await cookies()).get(GUEST_COOKIE)?.value, env.AUTH_SECRET);
}

/** Gast-Zugriff über das Share-Cookie – nur auf das Board des Links. */
export async function shareAccess(boardId: string) {
  const found = await shareLinkFor((await cookies()).get(SHARE_COOKIE)?.value);
  if (!found || found.board.id !== boardId) return null;
  return { link: found.link, board: found.board, boardRole: found.link.role as BoardRole };
}

export { readBody, readJson, TOO_LARGE, tooLarge } from "./body";
