import { randomInt } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { slugify, withSuffix, type WorkspaceRole } from "@wytboard/shared";
import type { Database } from "../client.js";
import { user, workspace, workspaceMember } from "../schema/index.js";

export type WorkspaceRow = typeof workspace.$inferSelect;
export interface Membership {
  workspace: WorkspaceRow;
  role: WorkspaceRole;
}

/** Vier Zeichen a-z0-9 aus dem CSPRNG (kein Math.random, auch wo es kein Geheimnis ist) */
const randomSuffix = () => Array.from({ length: 4 }, () => randomInt(36).toString(36)).join("");

/** Legt einen Workspace an und macht den Nutzer zum Owner. Slug wird bei Kollision eindeutig gemacht. */
export async function createWorkspaceWithOwner(
  db: Database,
  input: { name: string; userId: string },
): Promise<WorkspaceRow> {
  const base = slugify(input.name);
  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = attempt === 0 ? base : withSuffix(base, randomSuffix());
    const created = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(workspace)
        .values({ name: input.name, slug })
        .onConflictDoNothing({ target: workspace.slug })
        .returning();
      if (!row) return null;
      await tx
        .insert(workspaceMember)
        .values({ workspaceId: row.id, userId: input.userId, role: "owner" });
      return row;
    });
    if (created) return created;
  }
  throw new Error("Kein freier Slug gefunden");
}

export async function listWorkspacesForUser(db: Database, userId: string): Promise<Membership[]> {
  const rows = await db
    .select({ workspace, role: workspaceMember.role })
    .from(workspaceMember)
    .innerJoin(workspace, eq(workspace.id, workspaceMember.workspaceId))
    .where(eq(workspaceMember.userId, userId))
    .orderBy(asc(workspace.name));
  return rows;
}

export async function findMembership(
  db: Database,
  ref: { slug: string } | { workspaceId: string },
  userId: string,
): Promise<Membership | null> {
  const match = "slug" in ref ? eq(workspace.slug, ref.slug) : eq(workspace.id, ref.workspaceId);
  const [row] = await db
    .select({ workspace, role: workspaceMember.role })
    .from(workspaceMember)
    .innerJoin(workspace, eq(workspace.id, workspaceMember.workspaceId))
    .where(and(match, eq(workspaceMember.userId, userId)))
    .limit(1);
  return row ?? null;
}

export async function listMembers(db: Database, workspaceId: string) {
  return db
    .select({
      userId: user.id,
      name: user.name,
      email: user.email,
      role: workspaceMember.role,
      joinedAt: workspaceMember.createdAt,
    })
    .from(workspaceMember)
    .innerJoin(user, eq(user.id, workspaceMember.userId))
    .where(eq(workspaceMember.workspaceId, workspaceId))
    .orderBy(asc(user.name));
}

export async function setMemberRole(
  db: Database,
  workspaceId: string,
  userId: string,
  role: WorkspaceRole,
): Promise<void> {
  await db
    .update(workspaceMember)
    .set({ role })
    .where(and(eq(workspaceMember.workspaceId, workspaceId), eq(workspaceMember.userId, userId)));
}

export async function removeMember(db: Database, workspaceId: string, userId: string) {
  await db
    .delete(workspaceMember)
    .where(and(eq(workspaceMember.workspaceId, workspaceId), eq(workspaceMember.userId, userId)));
}

export async function countOwners(db: Database, workspaceId: string): Promise<number> {
  const rows = await db
    .select({ userId: workspaceMember.userId })
    .from(workspaceMember)
    .where(and(eq(workspaceMember.workspaceId, workspaceId), eq(workspaceMember.role, "owner")));
  return rows.length;
}

export async function setUserName(db: Database, userId: string, name: string): Promise<void> {
  await db.update(user).set({ name }).where(eq(user.id, userId));
}

/** Vom Betreiber gesperrt? (ADR-003) Unbekannter Workspace gilt als gesperrt – kein Zugang. */
export async function isWorkspaceLocked(db: Database, workspaceId: string): Promise<boolean> {
  const [row] = await db
    .select({ lockedAt: workspace.lockedAt })
    .from(workspace)
    .where(eq(workspace.id, workspaceId))
    .limit(1);
  return !row || row.lockedAt !== null;
}
