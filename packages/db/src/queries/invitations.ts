import { and, eq, gt, isNull } from "drizzle-orm";
import { TECH_LIMITS, type WorkspaceRole } from "@wytboard/shared";
import type { Database } from "../client.js";
import { invitation, user, workspace, workspaceMember } from "../schema/index.js";

export interface NewInvitation {
  email: string;
  tokenHash: string;
}

/**
 * Legt Einladungen an. Bereits Mitglieder werden übersprungen, eine ältere offene Einladung an
 * dieselbe Adresse wird ersetzt. Gibt die Adressen zurück, die tatsächlich eingeladen wurden.
 */
export async function createInvitations(
  db: Database,
  input: {
    workspaceId: string;
    role: WorkspaceRole;
    invitedBy: string;
    invites: NewInvitation[];
  },
): Promise<{ invited: string[]; alreadyMembers: string[] }> {
  const expiresAt = new Date(Date.now() + TECH_LIMITS.invitationTtlDays * 24 * 60 * 60 * 1000);
  return db.transaction(async (tx) => {
    const members = await tx
      .select({ email: user.email })
      .from(workspaceMember)
      .innerJoin(user, eq(user.id, workspaceMember.userId))
      .where(eq(workspaceMember.workspaceId, input.workspaceId));
    const memberEmails = new Set(members.map((m) => m.email.toLowerCase()));

    const invited: string[] = [];
    const alreadyMembers: string[] = [];
    const seen = new Set<string>();
    for (const { email, tokenHash } of input.invites) {
      const normalized = email.toLowerCase();
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      if (memberEmails.has(normalized)) {
        alreadyMembers.push(normalized);
        continue;
      }
      await tx
        .delete(invitation)
        .where(
          and(
            eq(invitation.workspaceId, input.workspaceId),
            eq(invitation.email, normalized),
            isNull(invitation.acceptedAt),
          ),
        );
      await tx.insert(invitation).values({
        workspaceId: input.workspaceId,
        email: normalized,
        role: input.role,
        tokenHash,
        invitedBy: input.invitedBy,
        expiresAt,
      });
      invited.push(normalized);
    }
    return { invited, alreadyMembers };
  });
}

/** Offene, gültige Einladung zum Token-Hash samt Workspace. */
export async function findOpenInvitation(db: Database, tokenHash: string) {
  const [row] = await db
    .select({ invitation, workspace })
    .from(invitation)
    .innerJoin(workspace, eq(workspace.id, invitation.workspaceId))
    .where(
      and(
        eq(invitation.tokenHash, tokenHash),
        isNull(invitation.acceptedAt),
        gt(invitation.expiresAt, new Date()),
      ),
    )
    .limit(1);
  return row ?? null;
}

/**
 * Nimmt eine Einladung an – nur, wenn die Adresse zum angemeldeten Nutzer passt.
 * Gibt den Workspace-Slug zurück oder null, wenn die Einladung nicht (mehr) gilt.
 */
export async function acceptInvitation(
  db: Database,
  input: { tokenHash: string; userId: string; email: string },
): Promise<string | null> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ invitation, slug: workspace.slug })
      .from(invitation)
      .innerJoin(workspace, eq(workspace.id, invitation.workspaceId))
      .where(
        and(
          eq(invitation.tokenHash, input.tokenHash),
          eq(invitation.email, input.email.toLowerCase()),
          isNull(invitation.acceptedAt),
          gt(invitation.expiresAt, new Date()),
        ),
      )
      .for("update", { of: invitation })
      .limit(1);
    if (!row) return null;
    await tx
      .insert(workspaceMember)
      .values({
        workspaceId: row.invitation.workspaceId,
        userId: input.userId,
        role: row.invitation.role,
      })
      .onConflictDoNothing();
    await tx
      .update(invitation)
      .set({ acceptedAt: new Date() })
      .where(eq(invitation.id, row.invitation.id));
    return row.slug;
  });
}

export async function listOpenInvitations(db: Database, workspaceId: string) {
  return db
    .select({
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
    })
    .from(invitation)
    .where(
      and(
        eq(invitation.workspaceId, workspaceId),
        isNull(invitation.acceptedAt),
        gt(invitation.expiresAt, new Date()),
      ),
    );
}

export async function revokeInvitation(db: Database, workspaceId: string, invitationId: string) {
  await db
    .delete(invitation)
    .where(and(eq(invitation.workspaceId, workspaceId), eq(invitation.id, invitationId)));
}
