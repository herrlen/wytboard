import { and, desc, eq, isNull } from "drizzle-orm";
import type { BoardRole, ShareLinkRole } from "@wytboard/shared";
import type { Database } from "../client.js";
import {
  board,
  boardMember,
  shareLink,
  user,
  workspace,
  workspaceMember,
} from "../schema/index.js";

export type ShareLinkRow = typeof shareLink.$inferSelect;

export async function createShareLink(
  db: Database,
  input: {
    id: string;
    workspaceId: string;
    boardId: string;
    tokenHash: string;
    role: ShareLinkRole;
    createdBy: string;
  },
): Promise<ShareLinkRow> {
  const [row] = await db.insert(shareLink).values(input).returning();
  return row!;
}

/** Aktive Links eines Boards (ohne widerrufene), neueste zuerst. */
export async function listShareLinks(
  db: Database,
  workspaceId: string,
  boardId: string,
): Promise<Omit<ShareLinkRow, "tokenHash">[]> {
  return db
    .select({
      id: shareLink.id,
      workspaceId: shareLink.workspaceId,
      boardId: shareLink.boardId,
      role: shareLink.role,
      createdBy: shareLink.createdBy,
      createdAt: shareLink.createdAt,
      revokedAt: shareLink.revokedAt,
    })
    .from(shareLink)
    .where(
      and(
        eq(shareLink.workspaceId, workspaceId),
        eq(shareLink.boardId, boardId),
        isNull(shareLink.revokedAt),
      ),
    )
    .orderBy(desc(shareLink.createdAt));
}

export async function revokeShareLink(
  db: Database,
  workspaceId: string,
  boardId: string,
  linkId: string,
): Promise<void> {
  await db
    .update(shareLink)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(shareLink.workspaceId, workspaceId),
        eq(shareLink.boardId, boardId),
        eq(shareLink.id, linkId),
      ),
    );
}

/**
 * Link per Token-Hash finden – nur aktive Links auf Boards außerhalb des Papierkorbs, in nicht
 * gesperrten Workspaces (ADR-003). Der Workspace ergibt sich aus dem Link selbst (Gäste sind
 * keine Mitglieder).
 */
export async function findShareLink(db: Database, tokenHash: string) {
  const [row] = await db
    .select({ link: shareLink, board })
    .from(shareLink)
    .innerJoin(
      board,
      and(eq(board.id, shareLink.boardId), eq(board.workspaceId, shareLink.workspaceId)),
    )
    .innerJoin(workspace, and(eq(workspace.id, shareLink.workspaceId), isNull(workspace.lockedAt)))
    .where(
      and(eq(shareLink.tokenHash, tokenHash), isNull(shareLink.revokedAt), isNull(board.deletedAt)),
    )
    .limit(1);
  return row ?? null;
}

/** Ist der Link noch aktiv? (Sync-Server prüft beim Connect) */
export async function isShareLinkActive(
  db: Database,
  workspaceId: string,
  linkId: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: shareLink.id })
    .from(shareLink)
    .where(
      and(
        eq(shareLink.workspaceId, workspaceId),
        eq(shareLink.id, linkId),
        isNull(shareLink.revokedAt),
      ),
    )
    .limit(1);
  return !!row;
}

/** Rolle eines aktiven Links auf dieses Board, sonst null (Sync-Server: Connect und Recheck). */
export async function activeShareLinkRole(
  db: Database,
  workspaceId: string,
  boardId: string,
  linkId: string,
): Promise<ShareLinkRole | null> {
  const [row] = await db
    .select({ role: shareLink.role })
    .from(shareLink)
    .where(
      and(
        eq(shareLink.workspaceId, workspaceId),
        eq(shareLink.boardId, boardId),
        eq(shareLink.id, linkId),
        isNull(shareLink.revokedAt),
      ),
    )
    .limit(1);
  return row?.role ?? null;
}

/** Board-spezifische Rolle eines Nutzers (überschreibt die Workspace-Rolle), sonst null. */
export async function getBoardMemberRole(
  db: Database,
  workspaceId: string,
  boardId: string,
  userId: string,
): Promise<BoardRole | null> {
  const [row] = await db
    .select({ role: boardMember.role })
    .from(boardMember)
    .where(
      and(
        eq(boardMember.workspaceId, workspaceId),
        eq(boardMember.boardId, boardId),
        eq(boardMember.userId, userId),
      ),
    )
    .limit(1);
  return row?.role ?? null;
}

/** Rolle auf einem Board setzen; nur für Mitglieder desselben Workspaces. */
export async function setBoardMemberRole(
  db: Database,
  workspaceId: string,
  boardId: string,
  userId: string,
  role: BoardRole,
): Promise<boolean> {
  const [member] = await db
    .select({ userId: workspaceMember.userId })
    .from(workspaceMember)
    .where(and(eq(workspaceMember.workspaceId, workspaceId), eq(workspaceMember.userId, userId)))
    .limit(1);
  if (!member) return false;
  await db
    .insert(boardMember)
    .values({ workspaceId, boardId, userId, role })
    .onConflictDoUpdate({ target: [boardMember.boardId, boardMember.userId], set: { role } });
  return true;
}

export async function removeBoardMemberRole(
  db: Database,
  workspaceId: string,
  boardId: string,
  userId: string,
): Promise<void> {
  await db
    .delete(boardMember)
    .where(
      and(
        eq(boardMember.workspaceId, workspaceId),
        eq(boardMember.boardId, boardId),
        eq(boardMember.userId, userId),
      ),
    );
}

/** Workspace-Mitglieder mit ihrer Board-Rolle (falls gesetzt) – für den Teilen-Dialog. */
export async function listBoardPeople(db: Database, workspaceId: string, boardId: string) {
  return db
    .select({
      userId: user.id,
      name: user.name,
      email: user.email,
      workspaceRole: workspaceMember.role,
      boardRole: boardMember.role,
    })
    .from(workspaceMember)
    .innerJoin(user, eq(user.id, workspaceMember.userId))
    .leftJoin(
      boardMember,
      and(
        eq(boardMember.userId, workspaceMember.userId),
        eq(boardMember.boardId, boardId),
        eq(boardMember.workspaceId, workspaceId),
      ),
    )
    .where(eq(workspaceMember.workspaceId, workspaceId))
    .orderBy(user.name);
}
