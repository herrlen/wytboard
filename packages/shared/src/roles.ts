import { z } from "zod";

export const WORKSPACE_ROLES = ["owner", "admin", "member", "guest"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];
export const workspaceRoleSchema = z.enum(WORKSPACE_ROLES);

export const BOARD_ROLES = ["owner", "editor", "commenter", "viewer"] as const;
export type BoardRole = (typeof BOARD_ROLES)[number];
export const boardRoleSchema = z.enum(BOARD_ROLES);

const BOARD_ROLE_RANK: Record<BoardRole, number> = {
  viewer: 0,
  commenter: 1,
  editor: 2,
  owner: 3,
};

/** true, wenn `role` mindestens die Rechte von `required` hat. */
export function hasBoardRole(role: BoardRole, required: BoardRole): boolean {
  return BOARD_ROLE_RANK[role] >= BOARD_ROLE_RANK[required];
}

export function canEditBoard(role: BoardRole): boolean {
  return hasBoardRole(role, "editor");
}

const WORKSPACE_ROLE_RANK: Record<WorkspaceRole, number> = {
  guest: 0,
  member: 1,
  admin: 2,
  owner: 3,
};

/** true, wenn `role` mindestens die Rechte von `required` hat. */
export function hasWorkspaceRole(role: WorkspaceRole, required: WorkspaceRole): boolean {
  return WORKSPACE_ROLE_RANK[role] >= WORKSPACE_ROLE_RANK[required];
}

/** Rollen, die ein Mitglied mit `role` vergeben darf (nie höher als die eigene, Owner nur durch Owner). */
export function assignableRoles(role: WorkspaceRole): WorkspaceRole[] {
  if (role === "owner") return ["owner", "admin", "member", "guest"];
  if (role === "admin") return ["admin", "member", "guest"];
  return [];
}

/** Rollen, die ein Share-Link vergeben kann (Board-Owner nur über Mitgliedschaft). */
export const SHARE_LINK_ROLES = ["viewer", "commenter", "editor"] as const;
export type ShareLinkRole = (typeof SHARE_LINK_ROLES)[number];
export const shareLinkRoleSchema = z.enum(SHARE_LINK_ROLES);

/** Standardrolle auf Boards aus der Workspace-Rolle. */
const DEFAULT_BOARD_ROLE: Record<WorkspaceRole, BoardRole> = {
  owner: "owner",
  admin: "owner",
  member: "editor",
  guest: "viewer",
};

/**
 * Effektive Board-Rolle eines Workspace-Mitglieds: Ein Eintrag in board_member überschreibt die
 * Standardrolle aus dem Workspace. Workspace-Owner und -Admins bleiben immer Board-Owner – sie
 * können sich nicht aussperren.
 */
export function effectiveBoardRole(
  workspaceRole: WorkspaceRole,
  boardMemberRole?: BoardRole | null,
): BoardRole {
  const base = DEFAULT_BOARD_ROLE[workspaceRole];
  if (base === "owner" || !boardMemberRole) return base;
  return boardMemberRole;
}
