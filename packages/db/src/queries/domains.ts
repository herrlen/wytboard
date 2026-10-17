import { and, eq, isNull, notExists } from "drizzle-orm";
import { companyDomain } from "@wytboard/shared";
import type { Database } from "../client.js";
import { workspace, workspaceMember } from "../schema/index.js";

/**
 * Workspace-Domain („Kollegen mit @firma.de dürfen beitreten“), Entscheidung ADR-002.
 * Rechte prüft die Web-App (nur Owner/Admin); hier gelten die Regeln, die nie verletzt werden
 * dürfen: keine Freemail-Domain, je Domain höchstens ein Workspace, Beitritt nur mit passender
 * Adresse.
 */

export type ClaimDomainResult =
  { ok: true; domain: string } | { ok: false; reason: "freemail" | "taken" };

/** Rolle beim Beitritt über die Domain: wie eine normale Einladung, nie Admin. */
export const DOMAIN_JOIN_ROLE = "member" as const;

function isUniqueViolation(error: unknown): boolean {
  for (let e: unknown = error; e && typeof e === "object"; e = (e as { cause?: unknown }).cause) {
    if ((e as { code?: unknown }).code === "23505") return true;
  }
  return false;
}

/**
 * Beansprucht die Domain der Adresse `adminEmail` für den Workspace. Freemail und ungültige
 * Adressen werden abgelehnt, ebenso eine Domain, die schon ein anderer Workspace hat (die
 * Unique-Bedingung entscheidet auch bei gleichzeitigen Anfragen).
 */
export async function claimWorkspaceDomain(
  db: Database,
  workspaceId: string,
  adminEmail: string,
): Promise<ClaimDomainResult> {
  const domain = companyDomain(adminEmail);
  if (!domain) return { ok: false, reason: "freemail" };
  try {
    await db.update(workspace).set({ domain }).where(eq(workspace.id, workspaceId));
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, reason: "taken" };
    throw error;
  }
  return { ok: true, domain };
}

/** Schaltet den Beitritt über die Domain aus. Bestehende Mitglieder bleiben. */
export async function releaseWorkspaceDomain(db: Database, workspaceId: string): Promise<void> {
  await db.update(workspace).set({ domain: null }).where(eq(workspace.id, workspaceId));
}

export interface JoinableWorkspace {
  id: string;
  name: string;
  slug: string;
}

/** Workspace, der die Firmen-Domain der Person beansprucht und in dem sie noch nicht Mitglied ist. */
export async function findJoinableWorkspace(
  db: Database,
  input: { userId: string; email: string },
): Promise<JoinableWorkspace | null> {
  const domain = companyDomain(input.email);
  if (!domain) return null;
  const [row] = await db
    .select({ id: workspace.id, name: workspace.name, slug: workspace.slug })
    .from(workspace)
    .where(
      and(
        eq(workspace.domain, domain),
        // Gesperrte Workspaces (ADR-003) bieten keinen Beitritt an
        isNull(workspace.lockedAt),
        notExists(
          db
            .select({ one: workspaceMember.userId })
            .from(workspaceMember)
            .where(
              and(
                eq(workspaceMember.workspaceId, workspace.id),
                eq(workspaceMember.userId, input.userId),
              ),
            ),
        ),
      ),
    )
    .limit(1);
  return row ?? null;
}

export interface DomainJoin {
  slug: string;
  name: string;
  domain: string;
  /** true nur, wenn die Person gerade neu Mitglied wurde (dann Admins benachrichtigen) */
  joined: boolean;
}

/**
 * Tritt dem Workspace bei – nur, wenn er die Firmen-Domain der Adresse (noch) beansprucht. Die
 * Prüfung läuft in derselben Transaktion wie das Eintragen (Zeile gesperrt): Wer die Domain
 * gerade ausschaltet, lässt niemanden mehr durch. Gibt den Workspace zurück oder null.
 * Bereits Mitglied: bleibt bei seiner Rolle, `joined` ist dann false.
 */
export async function joinWorkspaceByDomain(
  db: Database,
  input: { workspaceId: string; userId: string; email: string },
): Promise<DomainJoin | null> {
  const domain = companyDomain(input.email);
  if (!domain) return null;
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: workspace.id, slug: workspace.slug, name: workspace.name })
      .from(workspace)
      .where(
        and(
          eq(workspace.id, input.workspaceId),
          eq(workspace.domain, domain),
          isNull(workspace.lockedAt),
        ),
      )
      .for("update")
      .limit(1);
    if (!row) return null;
    // Eine Mitglieder-Grenze je Plan gibt es nicht (KONZEPT §3, limits.ts). Kommt eine dazu,
    // gehört ihre Prüfung hierher und in acceptInvitation.
    const inserted = await tx
      .insert(workspaceMember)
      .values({ workspaceId: row.id, userId: input.userId, role: DOMAIN_JOIN_ROLE })
      .onConflictDoNothing()
      .returning({ userId: workspaceMember.userId });
    return { slug: row.slug, name: row.name, domain, joined: inserted.length > 0 };
  });
}
