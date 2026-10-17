import { and, eq, sql } from "drizzle-orm";
import type { Database, Executor } from "../client.js";
import { asset, boardVersion } from "../schema/index.js";

export type AssetRow = typeof asset.$inferSelect;

export async function createAsset(
  db: Database,
  input: {
    id: string;
    workspaceId: string;
    boardId: string;
    path: string;
    mime: string;
    size: number;
    uploadedBy: string;
  },
): Promise<AssetRow> {
  const [row] = await db.insert(asset).values(input).returning();
  return row!;
}

export async function getAsset(
  db: Database,
  workspaceId: string,
  assetId: string,
): Promise<AssetRow | null> {
  const [row] = await db
    .select()
    .from(asset)
    .where(and(eq(asset.workspaceId, workspaceId), eq(asset.id, assetId)))
    .limit(1);
  return row ?? null;
}

/**
 * Belegter Speicher eines Workspaces in Bytes: Bilder plus gespeicherte Versionen (Kontingent
 * `workspaceStorageMaxBytes`). Vorschaubilder sind klein und begrenzt und zählen nicht mit.
 */
export async function workspaceStorageBytes(db: Executor, workspaceId: string): Promise<number> {
  const [assets] = await db
    .select({ bytes: sql<string | null>`sum(${asset.size})` })
    .from(asset)
    .where(eq(asset.workspaceId, workspaceId));
  const [versions] = await db
    .select({ bytes: sql<string | null>`sum(octet_length(${boardVersion.state}))` })
    .from(boardVersion)
    .where(eq(boardVersion.workspaceId, workspaceId));
  return Number(assets?.bytes ?? 0) + Number(versions?.bytes ?? 0);
}

/** Asset ohne Workspace-Kenntnis finden – nur, um danach die Mitgliedschaft zu prüfen. */
export async function findAssetWorkspace(db: Database, assetId: string): Promise<string | null> {
  const [row] = await db
    .select({ workspaceId: asset.workspaceId })
    .from(asset)
    .where(eq(asset.id, assetId))
    .limit(1);
  return row?.workspaceId ?? null;
}
