import { and, asc, count, desc, eq, lt, sql } from "drizzle-orm";
import { limitsFor, TECH_LIMITS } from "@wytboard/shared";
import type { Database, Executor } from "../client.js";
import { boardVersion, user, workspace, type BoardVersionKind } from "../schema/index.js";

export interface VersionInput {
  workspaceId: string;
  boardId: string;
  state: Uint8Array;
  kind: BoardVersionKind;
  label?: string | null;
  createdBy?: string | null;
  shapeCount: number;
}

/** Aufbewahrung des Workspaces in Tagen (aus dem Plan, Regel 2); 0 = keine Versionen. */
async function retentionDays(tx: Executor, workspaceId: string): Promise<number | null> {
  const [row] = await tx
    .select({ plan: workspace.plan })
    .from(workspace)
    .where(eq(workspace.id, workspaceId));
  return row ? limitsFor(row.plan).versionRetentionDays : 0;
}

/**
 * Version anlegen und aufräumen: zu alte Versionen (Plan) und – über `versionsMaxPerBoard` –
 * die ältesten automatischen fallen weg. Liefert die ID oder null, wenn der Plan keine erlaubt.
 */
export async function insertVersion(tx: Executor, input: VersionInput): Promise<string | null> {
  const days = await retentionDays(tx, input.workspaceId);
  if (days === 0) return null;
  const [row] = await tx
    .insert(boardVersion)
    .values({
      workspaceId: input.workspaceId,
      boardId: input.boardId,
      state: input.state,
      kind: input.kind,
      label: input.label ?? null,
      createdBy: input.createdBy ?? null,
      shapeCount: input.shapeCount,
    })
    .returning({ id: boardVersion.id });
  const scope = and(
    eq(boardVersion.workspaceId, input.workspaceId),
    eq(boardVersion.boardId, input.boardId),
  );
  if (days !== null) {
    await tx
      .delete(boardVersion)
      .where(and(scope, lt(boardVersion.createdAt, sql`now() - make_interval(days => ${days})`)));
  }
  const [{ n } = { n: 0 }] = await tx.select({ n: count() }).from(boardVersion).where(scope);
  const excess = n - TECH_LIMITS.versionsMaxPerBoard;
  if (excess > 0) {
    const oldest = tx
      .select({ id: boardVersion.id })
      .from(boardVersion)
      .where(and(scope, eq(boardVersion.kind, "auto")))
      .orderBy(asc(boardVersion.createdAt))
      .limit(excess);
    await tx.delete(boardVersion).where(sql`${boardVersion.id} in (${oldest})`);
  }
  return row?.id ?? null;
}

/** Zeitpunkt der letzten Version (für das stündliche Speichern) */
export async function lastVersionAt(
  tx: Executor,
  workspaceId: string,
  boardId: string,
): Promise<Date | null> {
  const [row] = await tx
    .select({ at: boardVersion.createdAt })
    .from(boardVersion)
    .where(and(eq(boardVersion.workspaceId, workspaceId), eq(boardVersion.boardId, boardId)))
    .orderBy(desc(boardVersion.createdAt))
    .limit(1);
  return row?.at ?? null;
}

export async function createVersion(db: Database, input: VersionInput): Promise<string | null> {
  return db.transaction((tx) => insertVersion(tx, input));
}

/** Versionen eines Boards, neueste zuerst – ohne Stand, mit Namen der Person. */
export async function listVersions(db: Database, workspaceId: string, boardId: string) {
  return db
    .select({
      id: boardVersion.id,
      kind: boardVersion.kind,
      label: boardVersion.label,
      shapeCount: boardVersion.shapeCount,
      createdAt: boardVersion.createdAt,
      createdByName: user.name,
    })
    .from(boardVersion)
    .leftJoin(user, eq(user.id, boardVersion.createdBy))
    .where(and(eq(boardVersion.workspaceId, workspaceId), eq(boardVersion.boardId, boardId)))
    .orderBy(desc(boardVersion.createdAt));
}

export async function getVersionState(
  db: Database,
  workspaceId: string,
  boardId: string,
  versionId: string,
): Promise<Uint8Array | null> {
  const [row] = await db
    .select({ state: boardVersion.state })
    .from(boardVersion)
    .where(
      and(
        eq(boardVersion.workspaceId, workspaceId),
        eq(boardVersion.boardId, boardId),
        eq(boardVersion.id, versionId),
      ),
    )
    .limit(1);
  return row?.state ?? null;
}
