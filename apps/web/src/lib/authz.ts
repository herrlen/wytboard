import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { findBoardWorkspace, findMembership, getBoard, getBoardMemberRole } from "@wytboard/db";
import { effectiveBoardRole, hasWorkspaceRole, type WorkspaceRole } from "@wytboard/shared";
import { db } from "./db";
import { requireUser } from "./session";

type WorkspaceRef = { slug: string } | { workspaceId: string };

/** Hinweisseite für Mitglieder eines vom Betreiber gesperrten Workspaces (ADR-003). */
export const lockedPath = (slug: string) => `/gesperrt/${slug}`;

/**
 * Angemeldet und Mitglied im Workspace – sonst Login bzw. 404.
 * Nicht-Mitglieder bekommen bewusst 404 statt 403: Sie sollen nicht erfahren, ob es den Workspace gibt.
 * Gesperrter Workspace (ADR-003): Mitglieder landen auf „Workspace gesperrt“ – für Seiten und
 * Server Actions gleichermaßen, nichts darunter läuft weiter.
 */
export const requireMember = cache(async (ref: WorkspaceRef, next?: string) => {
  const user = await requireUser(next);
  const membership = await findMembership(db, ref, user.id);
  if (!membership) notFound();
  if (membership.workspace.lockedAt) redirect(lockedPath(membership.workspace.slug));
  return { user, workspace: membership.workspace, role: membership.role };
});

export async function requireRole(ref: WorkspaceRef, min: WorkspaceRole) {
  const ctx = await requireMember(ref);
  if (!hasWorkspaceRole(ctx.role, min)) notFound();
  return ctx;
}

/** Board samt Workspace, nur für Mitglieder dieses Workspaces. */
export async function requireBoard(boardId: string) {
  const workspaceId = await findBoardWorkspace(db, boardId);
  if (!workspaceId) notFound();
  const ctx = await requireMember({ workspaceId }, `/b/${boardId}`);
  const board = await getBoard(db, ctx.workspace.id, boardId);
  if (!board || board.deletedAt || board.isTemplate) notFound();
  const boardRole = effectiveBoardRole(
    ctx.role,
    await getBoardMemberRole(db, ctx.workspace.id, board.id, ctx.user.id),
  );
  return { ...ctx, board, boardRole };
}
