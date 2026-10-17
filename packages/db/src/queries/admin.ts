import { and, eq, sql } from "drizzle-orm";
import { usageMonth, type Plan } from "@wytboard/shared";
import type { Database } from "../client.js";
import { workspace } from "../schema/index.js";

/*
 * Betreiber-Übersicht /admin (ADR-003). Die EINZIGE bewusste Ausnahme von der Mandantentrennung
 * (CLAUDE.md, Regel 1): Diese Abfragen lesen über alle Workspaces hinweg – aber nur Kennzahlen
 * und den Owner-Kontakt, nie Board-Titel, Inhalte, Kommentare oder Dateien.
 * Aufruf ausschließlich nach `requireSuperadmin()` (apps/web/src/lib/superadmin.ts).
 */

export interface AdminWorkspaceRow {
  id: string;
  name: string;
  slug: string;
  domain: string | null;
  plan: Plan;
  createdAt: Date;
  lockedAt: Date | null;
  ownerName: string | null;
  ownerEmail: string | null;
  members: number;
  pendingInvites: number;
  boards: number;
  boardsInTrash: number;
  assetBytes: number;
  aiCreditsThisMonth: number;
  lastActivity: Date | null;
}

export const ADMIN_PAGE_SIZE = 50;

/** LIKE-Muster mit maskierten Sonderzeichen (%, _ und \ gelten wörtlich). */
function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

const toDate = (v: unknown): Date | null => (v == null ? null : new Date(v as string));

/** Neueste zuerst; `q` sucht in Name, Slug, Domain und E-Mail des Owners. */
export async function listWorkspacesForAdmin(
  db: Database,
  input: { q?: string; page?: number; month?: string } = {},
): Promise<{ total: number; rows: AdminWorkspaceRow[] }> {
  const q = (input.q ?? "").trim();
  const page = Math.max(1, Math.floor(input.page ?? 1));
  const month = input.month ?? usageMonth();
  const pattern = likePattern(q);
  const owner = sql`left join lateral (
      select u.name, u.email from workspace_member m join "user" u on u.id = m.user_id
      where m.workspace_id = w.id and m.role = 'owner'
      order by m.created_at limit 1
    ) o on true`;
  const match = q
    ? sql`where w.name ilike ${pattern} or w.slug ilike ${pattern}
        or w.domain ilike ${pattern} or o.email ilike ${pattern}`
    : sql``;

  const [counted] = await db.execute<{ total: number }>(
    sql`select count(*)::int as total from workspace w ${owner} ${match}`,
  );
  const rows = await db.execute<Record<string, unknown>>(sql`
    select w.id, w.name, w.slug, w.domain, w.plan, w.created_at, w.locked_at,
      o.name as owner_name, o.email as owner_email,
      (select count(*)::int from workspace_member m where m.workspace_id = w.id) as members,
      (select count(*)::int from invitation i
        where i.workspace_id = w.id and i.accepted_at is null and i.expires_at > now()) as pending_invites,
      (select count(*)::int from board b
        where b.workspace_id = w.id and b.is_template = false and b.deleted_at is null) as boards,
      (select count(*)::int from board b
        where b.workspace_id = w.id and b.is_template = false and b.deleted_at is not null) as boards_in_trash,
      (select coalesce(sum(a.size), 0)::bigint from asset a where a.workspace_id = w.id) as asset_bytes,
      (select coalesce(sum(u.credits), 0)::int from ai_usage u
        where u.workspace_id = w.id and u.month = ${month}) as ai_credits,
      greatest(
        (select max(d.updated_at) from board_document d where d.workspace_id = w.id),
        (select max(b.updated_at) from board b where b.workspace_id = w.id)
      ) as last_activity
    from workspace w
    ${owner}
    ${match}
    order by w.created_at desc, w.id
    limit ${ADMIN_PAGE_SIZE} offset ${(page - 1) * ADMIN_PAGE_SIZE}`);

  return {
    total: counted?.total ?? 0,
    rows: rows.map((r) => ({
      id: r.id as string,
      name: r.name as string,
      slug: r.slug as string,
      domain: (r.domain as string | null) ?? null,
      plan: r.plan as Plan,
      createdAt: toDate(r.created_at)!,
      lockedAt: toDate(r.locked_at),
      ownerName: (r.owner_name as string | null) ?? null,
      ownerEmail: (r.owner_email as string | null) ?? null,
      members: Number(r.members),
      pendingInvites: Number(r.pending_invites),
      boards: Number(r.boards),
      boardsInTrash: Number(r.boards_in_trash),
      assetBytes: Number(r.asset_bytes),
      aiCreditsThisMonth: Number(r.ai_credits),
      lastActivity: toDate(r.last_activity),
    })),
  };
}

export interface PlatformTotals {
  workspaces: number;
  users: number;
  boards: number;
  /** Personen mit einer Sitzung, die in den letzten 7 Tagen genutzt wurde */
  activeUsers7d: number;
}

export async function platformTotalsForAdmin(db: Database): Promise<PlatformTotals> {
  const [r] = await db.execute<Record<string, unknown>>(sql`
    select (select count(*)::int from workspace) as workspaces,
      (select count(*)::int from "user") as users,
      (select count(*)::int from board where deleted_at is null and is_template = false) as boards,
      (select count(distinct user_id)::int from session
        where updated_at > now() - interval '7 days') as active_users_7d`);
  return {
    workspaces: Number(r?.workspaces ?? 0),
    users: Number(r?.users ?? 0),
    boards: Number(r?.boards ?? 0),
    activeUsers7d: Number(r?.active_users_7d ?? 0),
  };
}

/** Sperren (jetzt) oder entsperren (null). Liefert false, wenn es den Workspace nicht gibt. */
export async function setWorkspaceLockedForAdmin(
  db: Database,
  workspaceId: string,
  locked: boolean,
): Promise<boolean> {
  const rows = await db
    .update(workspace)
    .set({ lockedAt: locked ? new Date() : null, updatedAt: new Date() })
    .where(eq(workspace.id, workspaceId))
    .returning({ id: workspace.id });
  return rows.length > 0;
}

/**
 * Löscht einen Workspace endgültig samt allem, was daran hängt (Fremdschlüssel mit Cascade:
 * Mitglieder, Einladungen, Ordner, Boards mit Dokumenten, Versionen, Kommentaren, Assets,
 * Share-Links, KI-Verbrauch). Nur, wenn `confirmSlug` exakt dem Slug entspricht.
 * Konten der Mitglieder bleiben bestehen. Dateien unter ASSETS_DIR räumt der Aufrufer weg.
 */
export async function deleteWorkspaceForAdmin(
  db: Database,
  workspaceId: string,
  confirmSlug: string,
): Promise<boolean> {
  if (!confirmSlug) return false;
  const rows = await db
    .delete(workspace)
    .where(and(eq(workspace.id, workspaceId), eq(workspace.slug, confirmSlug)))
    .returning({ id: workspace.id });
  return rows.length > 0;
}
