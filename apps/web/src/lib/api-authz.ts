import { findBoardWorkspace, findMembership, getBoard } from "@wytboard/db";
import { uuidSchema, type WorkspaceRole } from "@wytboard/shared";
import { db } from "./db";
import { getSession } from "./session";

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
  if (!workspaceId) return { ok: false, response: jsonError(404, "not_found") } as Denied;
  const membership = await findMembership(db, { workspaceId }, session.user.id);
  if (!membership) return { ok: false, response: jsonError(404, "not_found") } as Denied;
  const role: WorkspaceRole = membership.role;
  return {
    ok: true as const,
    user: session.user,
    workspace: membership.workspace,
    role,
    /** Gäste sehen nur (bis Sprint 3 Board-Rollen bringt) */
    canEdit: role !== "guest",
  };
}

/** Board-Zugriff: Mitglied im Workspace des Boards, Board nicht im Papierkorb. */
export async function boardAccess(boardId: string) {
  if (!uuidSchema.safeParse(boardId).success) {
    return { ok: false, response: jsonError(404, "not_found") } as Denied;
  }
  const ctx = await workspaceAccess(await findBoardWorkspace(db, boardId));
  if (!ctx.ok) return ctx;
  const board = await getBoard(db, ctx.workspace.id, boardId);
  if (!board || board.deletedAt)
    return { ok: false, response: jsonError(404, "not_found") } as Denied;
  return { ...ctx, board };
}

/** Größe aus Content-Length vorab prüfen, damit zu große Anfragen gar nicht erst gelesen werden. */
export function tooLarge(request: Request, max: number): boolean {
  const length = Number(request.headers.get("content-length"));
  return Number.isFinite(length) && length > max;
}
