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
