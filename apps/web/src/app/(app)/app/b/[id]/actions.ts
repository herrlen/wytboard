"use server";

import {
  createBoard,
  createShareLink,
  LimitError,
  listBoardPeople,
  listShareLinks,
  removeBoardMemberRole,
  renameBoard,
  revokeShareLink,
  setBoardMemberRole,
} from "@wytboard/db";
import {
  boardRoleSchema,
  boardTitleSchema,
  canEditWhileLocked,
  effectiveBoardRole,
  hasBoardRole,
  hasWorkspaceRole,
  shareLinkRoleSchema,
  uuidSchema,
  type BoardRole,
  type ShareLinkRole,
  type WorkspaceRole,
} from "@wytboard/shared";
import { boardAccess } from "@/lib/api-authz";
import { copyBoardContent, discardCopiedFiles } from "@/lib/board-copy";
import { db } from "@/lib/db";
import { shareToken, shareUrl } from "@/lib/share-links";
import { hashToken } from "@/lib/tokens";

/** Titel direkt auf der Board-Seite ändern – ohne Weiterleitung, das Board bleibt offen. */
export async function renameBoardInlineAction(
  boardId: string,
  title: string,
): Promise<{ ok: true; title: string } | { ok: false }> {
  const parsed = boardTitleSchema.safeParse(title);
  if (!uuidSchema.safeParse(boardId).success || !parsed.success) return { ok: false };
  const access = await boardAccess(boardId);
  // Wie im Dashboard: gesperrtes Board benennt nur der Owner um
  if (!access.ok || !canEditWhileLocked(access.boardRole, access.board.locked)) {
    return { ok: false };
  }
  await renameBoard(db, access.workspace.id, access.board.id, parsed.data);
  return { ok: true, title: parsed.data };
}

export interface SharePerson {
  userId: string;
  name: string;
  workspaceRole: WorkspaceRole;
  /** Effektive Rolle auf diesem Board */
  role: BoardRole;
  /** true = Rolle gilt nur für dieses Board (überschreibt den Workspace) */
  custom: boolean;
  self: boolean;
}

export interface ShareState {
  /** Links anlegen/widerrufen: Bearbeiter und Owner */
  canShare: boolean;
  /** Rollen von Mitgliedern ändern: nur Board-Owner */
  canManagePeople: boolean;
  links: { id: string; role: ShareLinkRole; url: string; createdAt: string }[];
  people: SharePerson[];
}

async function access(boardId: string) {
  if (!uuidSchema.safeParse(boardId).success) return null;
  const a = await boardAccess(boardId);
  return a.ok ? a : null;
}

/** Zustand des Teilen-Dialogs. E-Mail-Adressen werden bewusst nicht ausgeliefert (DSGVO). */
export async function loadShareStateAction(boardId: string): Promise<ShareState | null> {
  const a = await access(boardId);
  if (!a) return null;
  const canShare = a.canEdit;
  const canManagePeople = hasBoardRole(a.boardRole, "owner");
  const links = canShare ? await listShareLinks(db, a.workspace.id, a.board.id) : [];
  const people = await listBoardPeople(db, a.workspace.id, a.board.id);
  return {
    canShare,
    canManagePeople,
    links: links.map((l) => ({
      id: l.id,
      role: l.role,
      url: shareUrl(l.id),
      createdAt: l.createdAt.toISOString(),
    })),
    people: people.map((p) => ({
      userId: p.userId,
      name: p.name,
      workspaceRole: p.workspaceRole,
      role: effectiveBoardRole(p.workspaceRole, p.boardRole),
      custom: p.boardRole !== null && effectiveBoardRole(p.workspaceRole) !== "owner",
      self: p.userId === a.user.id,
    })),
  };
}

export async function createShareLinkAction(boardId: string, role: ShareLinkRole) {
  const a = await access(boardId);
  const parsed = shareLinkRoleSchema.safeParse(role);
  if (!a || !a.canEdit || !parsed.success) return null;
  const id = crypto.randomUUID();
  await createShareLink(db, {
    id,
    workspaceId: a.workspace.id,
    boardId: a.board.id,
    tokenHash: hashToken(shareToken(id)),
    role: parsed.data,
    createdBy: a.user.id,
  });
  return loadShareStateAction(boardId);
}

export async function revokeShareLinkAction(boardId: string, linkId: string) {
  const a = await access(boardId);
  if (!a || !a.canEdit || !uuidSchema.safeParse(linkId).success) return null;
  await revokeShareLink(db, a.workspace.id, a.board.id, linkId);
  return loadShareStateAction(boardId);
}

/** Board-Rolle eines Mitglieds setzen; "default" = wieder die Workspace-Rolle. */
export async function setBoardRoleAction(
  boardId: string,
  userId: string,
  role: BoardRole | "default",
) {
  const a = await access(boardId);
  if (!a || !hasBoardRole(a.boardRole, "owner") || userId === a.user.id) return null;
  if (role === "default") {
    await removeBoardMemberRole(db, a.workspace.id, a.board.id, userId);
  } else {
    const parsed = boardRoleSchema.safeParse(role);
    if (!parsed.success) return null;
    await setBoardMemberRole(db, a.workspace.id, a.board.id, userId, parsed.data);
  }
  return loadShareStateAction(boardId);
}

export type SaveTemplateResult = { ok: true } | { ok: false; reason: "denied" | "limit" | "error" };

/**
 * Aktuellen Stand als eigene Vorlage des Workspaces speichern (Kopie samt Bildern und
 * Vorschaubild). Nur Workspace-Mitglieder ab „member“ – Gäste nicht.
 */
export async function saveAsTemplateAction(
  boardId: string,
  title: string,
): Promise<SaveTemplateResult> {
  const parsed = boardTitleSchema.safeParse(title);
  const a = await access(boardId);
  if (!a || !parsed.success || a.board.isTemplate || !hasWorkspaceRole(a.role, "member")) {
    return { ok: false, reason: "denied" };
  }
  const id = crypto.randomUUID();
  try {
    const content = await copyBoardContent(a.workspace.id, a.board.id, id);
    await createBoard(db, {
      id,
      workspaceId: a.workspace.id,
      plan: a.workspace.plan,
      title: parsed.data,
      createdBy: a.user.id,
      isTemplate: true,
      content,
    });
    return { ok: true };
  } catch (error) {
    await discardCopiedFiles(a.workspace.id, id);
    if (error instanceof LimitError) return { ok: false, reason: "limit" };
    return { ok: false, reason: "error" };
  }
}
