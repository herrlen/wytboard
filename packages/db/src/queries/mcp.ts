import { and, asc, count, desc, eq, gt, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { TECH_LIMITS, type BoardRole, type Plan, type WorkspaceRole } from "@wytboard/shared";
import type { Database } from "../client.js";
import {
  apiToken,
  boardDocument,
  boardMember,
  oauthAccessToken,
  oauthClient,
  oauthConsent,
  oauthRefreshToken,
  oauthWorkspace,
  user,
  workspace,
  workspaceMember,
} from "../schema/index.js";
import { LimitError } from "./errors.js";

/*
 * Zugang für Claude über den MCP-Server (ADR-008). Dieses Paket kennt keine Klartext-Tokens: Die
 * Web-App erzeugt sie, hasht sie (SHA-256) und übergibt nur den Hash. Jede Prüfung liest
 * Mitgliedschaft und Sperre neu – ein entfernter Mitarbeiter oder ein gesperrter Workspace
 * verliert den Zugang beim nächsten Aufruf.
 */

/** Wer über ein Token bzw. eine OAuth-Verbindung handelt – Rechte aus der Datenbank, nie gecacht. */
export interface McpActor {
  /** `api:<uuid>` bzw. `oauth:<id>` – für Rate-Limit und Protokoll (ohne Personendaten) */
  tokenId: string;
  kind: "api" | "oauth";
  userId: string;
  userName: string;
  workspaceId: string;
  workspaceRole: WorkspaceRole;
  plan: Plan;
}

export interface ApiTokenListItem {
  id: string;
  name: string;
  createdBy: string | null;
  createdAt: Date;
  lastUsedAt: Date | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
  /** Abgelaufen (Uhr der Datenbank) */
  expired: boolean;
}

/** Nicht widerrufen und nicht abgelaufen */
const usable = (now: Date) =>
  and(isNull(apiToken.revokedAt), or(isNull(apiToken.expiresAt), gt(apiToken.expiresAt, now)));

/** Alle Tokens eines Workspaces (für Admins), neueste zuerst. */
export async function listApiTokens(
  db: Database,
  workspaceId: string,
): Promise<ApiTokenListItem[]> {
  return db
    .select({
      id: apiToken.id,
      name: apiToken.name,
      createdBy: user.name,
      createdAt: apiToken.createdAt,
      lastUsedAt: apiToken.lastUsedAt,
      expiresAt: apiToken.expiresAt,
      revokedAt: apiToken.revokedAt,
      expired: sql<boolean>`coalesce(${apiToken.expiresAt} <= now(), false)`,
    })
    .from(apiToken)
    .leftJoin(user, eq(user.id, apiToken.userId))
    .where(eq(apiToken.workspaceId, workspaceId))
    .orderBy(desc(apiToken.createdAt));
}

/**
 * Token anlegen; höchstens `mcpTokensPerWorkspace` aktive je Workspace. Die Zählung und das
 * Einfügen laufen unter einer Sperre der Workspace-Zeile, damit parallele Anfragen das Limit
 * nicht überholen. Wirft LimitError("mcpTokens").
 */
export async function createApiToken(
  db: Database,
  input: {
    workspaceId: string;
    userId: string;
    name: string;
    tokenHash: string;
    expiresAt: Date | null;
  },
  now = new Date(),
): Promise<{ id: string }> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select id from workspace where id = ${input.workspaceId} for update`);
    const [row] = await tx
      .select({ n: count() })
      .from(apiToken)
      .where(and(eq(apiToken.workspaceId, input.workspaceId), usable(now)));
    if ((row?.n ?? 0) >= TECH_LIMITS.mcpTokensPerWorkspace) throw new LimitError("mcpTokens");
    const [created] = await tx
      .insert(apiToken)
      .values({
        workspaceId: input.workspaceId,
        userId: input.userId,
        name: input.name,
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
      })
      .returning({ id: apiToken.id });
    return created!;
  });
}

/** Widerrufen (nur im eigenen Workspace). Liefert false, wenn es nichts zu widerrufen gab. */
export async function revokeApiToken(
  db: Database,
  workspaceId: string,
  tokenId: string,
): Promise<boolean> {
  const rows = await db
    .update(apiToken)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(apiToken.workspaceId, workspaceId),
        eq(apiToken.id, tokenId),
        isNull(apiToken.revokedAt),
      ),
    )
    .returning({ id: apiToken.id });
  return rows.length > 0;
}

/**
 * Token-Hash → Handelnde Person samt Workspace. Null, wenn das Token widerrufen oder abgelaufen
 * ist, die Person nicht mehr Mitglied ist oder der Workspace gesperrt ist.
 */
export async function authenticateApiToken(
  db: Database,
  tokenHash: string,
  now = new Date(),
): Promise<McpActor | null> {
  const [row] = await db
    .select({
      id: apiToken.id,
      lastUsedAt: apiToken.lastUsedAt,
      userId: apiToken.userId,
      userName: user.name,
      workspaceId: apiToken.workspaceId,
      workspaceRole: workspaceMember.role,
      plan: workspace.plan,
    })
    .from(apiToken)
    .innerJoin(
      workspaceMember,
      and(
        eq(workspaceMember.workspaceId, apiToken.workspaceId),
        eq(workspaceMember.userId, apiToken.userId),
      ),
    )
    .innerJoin(workspace, and(eq(workspace.id, apiToken.workspaceId), isNull(workspace.lockedAt)))
    .innerJoin(user, eq(user.id, apiToken.userId))
    .where(and(eq(apiToken.tokenHash, tokenHash), usable(now)))
    .limit(1);
  if (!row) return null;
  // „Zuletzt benutzt“ höchstens einmal pro Minute schreiben
  const minuteAgo = new Date(now.getTime() - 60_000);
  if (!row.lastUsedAt || row.lastUsedAt < minuteAgo) {
    await db
      .update(apiToken)
      .set({ lastUsedAt: now })
      .where(
        and(
          eq(apiToken.id, row.id),
          or(isNull(apiToken.lastUsedAt), lt(apiToken.lastUsedAt, minuteAgo)),
        ),
      );
  }
  return {
    tokenId: `api:${row.id}`,
    kind: "api",
    userId: row.userId,
    userName: row.userName,
    workspaceId: row.workspaceId,
    workspaceRole: row.workspaceRole,
    plan: row.plan,
  };
}

/**
 * OAuth-Access-Token (Hash) → Person und der auf der Zustimmungsseite gewählte Workspace.
 * Audience: nur Tokens, die für genau diese Ressource (`resource`, RFC 8707) ausgestellt wurden.
 */
export async function authenticateOAuthAccessToken(
  db: Database,
  tokenHash: string,
  resource: string,
  now = new Date(),
): Promise<McpActor | null> {
  const [row] = await db
    .select({
      id: oauthAccessToken.id,
      resources: oauthAccessToken.resources,
      userId: oauthWorkspace.userId,
      userName: user.name,
      workspaceId: oauthWorkspace.workspaceId,
      workspaceRole: workspaceMember.role,
      plan: workspace.plan,
    })
    .from(oauthAccessToken)
    .innerJoin(
      oauthWorkspace,
      and(
        eq(oauthWorkspace.userId, oauthAccessToken.userId),
        eq(oauthWorkspace.clientId, oauthAccessToken.clientId),
      ),
    )
    .innerJoin(
      workspaceMember,
      and(
        eq(workspaceMember.workspaceId, oauthWorkspace.workspaceId),
        eq(workspaceMember.userId, oauthWorkspace.userId),
      ),
    )
    .innerJoin(
      workspace,
      and(eq(workspace.id, oauthWorkspace.workspaceId), isNull(workspace.lockedAt)),
    )
    .innerJoin(
      oauthClient,
      and(eq(oauthClient.clientId, oauthAccessToken.clientId), eq(oauthClient.disabled, false)),
    )
    .innerJoin(user, eq(user.id, oauthWorkspace.userId))
    .where(
      and(
        eq(oauthAccessToken.token, tokenHash),
        isNull(oauthAccessToken.revoked),
        gt(oauthAccessToken.expiresAt, now),
      ),
    )
    .limit(1);
  if (!row || !row.resources?.includes(resource)) return null;
  return {
    tokenId: `oauth:${row.id}`,
    kind: "oauth",
    userId: row.userId,
    userName: row.userName,
    workspaceId: row.workspaceId,
    workspaceRole: row.workspaceRole,
    plan: row.plan,
  };
}

/** Workspace, in dem eine OAuth-App für diese Person handelt (Zustimmungsseite). */
export async function setOAuthWorkspace(
  db: Database,
  input: { userId: string; clientId: string; workspaceId: string },
): Promise<void> {
  await db
    .insert(oauthWorkspace)
    .values(input)
    .onConflictDoUpdate({
      target: [oauthWorkspace.userId, oauthWorkspace.clientId],
      set: { workspaceId: input.workspaceId, createdAt: new Date() },
    });
}

export interface OAuthConnection {
  clientId: string;
  name: string | null;
  createdAt: Date;
}

/** Verbundene Apps dieser Person in diesem Workspace. */
export async function listOAuthConnections(
  db: Database,
  workspaceId: string,
  userId: string,
): Promise<OAuthConnection[]> {
  return db
    .select({
      clientId: oauthWorkspace.clientId,
      name: oauthClient.name,
      createdAt: oauthWorkspace.createdAt,
    })
    .from(oauthWorkspace)
    .innerJoin(oauthClient, eq(oauthClient.clientId, oauthWorkspace.clientId))
    .where(and(eq(oauthWorkspace.workspaceId, workspaceId), eq(oauthWorkspace.userId, userId)))
    .orderBy(asc(oauthWorkspace.createdAt));
}

/** Zahl der OAuth-Verbindungen im Workspace (alle Personen) – für die Admin-Übersicht. */
export async function countOAuthConnections(db: Database, workspaceId: string): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(oauthWorkspace)
    .where(eq(oauthWorkspace.workspaceId, workspaceId));
  return row?.n ?? 0;
}

/**
 * App trennen: Zustimmung, alle Tokens dieser App für diese Person und die Workspace-Wahl. Nur,
 * wenn die Verbindung zu diesem Workspace gehört. Liefert false, wenn es keine gab.
 */
export async function revokeOAuthConnection(
  db: Database,
  input: { workspaceId: string; userId: string; clientId: string },
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [choice] = await tx
      .select({ clientId: oauthWorkspace.clientId })
      .from(oauthWorkspace)
      .where(
        and(
          eq(oauthWorkspace.workspaceId, input.workspaceId),
          eq(oauthWorkspace.userId, input.userId),
          eq(oauthWorkspace.clientId, input.clientId),
        ),
      );
    if (!choice) return false;
    const { userId, clientId } = input;
    await tx
      .delete(oauthAccessToken)
      .where(and(eq(oauthAccessToken.userId, userId), eq(oauthAccessToken.clientId, clientId)));
    await tx
      .delete(oauthRefreshToken)
      .where(and(eq(oauthRefreshToken.userId, userId), eq(oauthRefreshToken.clientId, clientId)));
    await tx
      .delete(oauthConsent)
      .where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId)));
    await tx
      .delete(oauthWorkspace)
      .where(
        and(eq(oauthWorkspace.userId, input.userId), eq(oauthWorkspace.clientId, input.clientId)),
      );
    return true;
  });
}

/** Name und registrierte Weiterleitungen einer (nicht deaktivierten) App – Zustimmungsseite. */
export async function findOAuthClient(
  db: Database,
  clientId: string,
): Promise<{ name: string | null; redirectUris: string[] } | null> {
  if (!clientId || clientId.length > 200) return null;
  const [row] = await db
    .select({ name: oauthClient.name, redirectUris: oauthClient.redirectUris })
    .from(oauthClient)
    .where(and(eq(oauthClient.clientId, clientId), eq(oauthClient.disabled, false)))
    .limit(1);
  return row ?? null;
}

/** Board-Rollen einer Person aus board_member (Abweichungen von der Workspace-Rolle). */
export async function listBoardMemberRoles(
  db: Database,
  workspaceId: string,
  userId: string,
): Promise<Map<string, BoardRole>> {
  const rows = await db
    .select({ boardId: boardMember.boardId, role: boardMember.role })
    .from(boardMember)
    .where(and(eq(boardMember.workspaceId, workspaceId), eq(boardMember.userId, userId)));
  return new Map(rows.map((r) => [r.boardId, r.role]));
}

/** Gespeicherte Stände mehrerer Boards eines Workspaces (für die Suche). */
export async function getBoardDocuments(
  db: Database,
  workspaceId: string,
  boardIds: readonly string[],
): Promise<Map<string, Uint8Array>> {
  if (boardIds.length === 0) return new Map();
  const rows = await db
    .select({ boardId: boardDocument.boardId, state: boardDocument.state })
    .from(boardDocument)
    .where(
      and(
        eq(boardDocument.workspaceId, workspaceId),
        inArray(boardDocument.boardId, [...boardIds]),
      ),
    );
  return new Map(rows.map((r) => [r.boardId, r.state]));
}
