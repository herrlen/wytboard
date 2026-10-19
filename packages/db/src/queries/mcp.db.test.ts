import { createHash, randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { TECH_LIMITS } from "@wytboard/shared";
import { createDb } from "../client.js";
import {
  apiToken,
  oauthAccessToken,
  oauthClient,
  user,
  workspace,
  workspaceMember,
} from "../schema/index.js";
import { LimitError } from "./errors.js";
import {
  authenticateApiToken,
  authenticateOAuthAccessToken,
  createApiToken,
  createWorkspaceWithOwner,
  listApiTokens,
  listOAuthConnections,
  removeMember,
  revokeApiToken,
  revokeOAuthConnection,
  setMemberRole,
  setOAuthWorkspace,
  type WorkspaceRow,
} from "./index.js";

const db = createDb(
  process.env.DATABASE_URL ?? "postgres://wytboard:wytboard@localhost:5452/wytboard",
  { max: 2 },
);
const run = Date.now().toString(36);
const userIds: string[] = [];
const workspaceIds: string[] = [];
const clientIds: string[] = [];
const RESOURCE = "http://app.localhost:3000/mcp";

const hash = (raw: string) => createHash("sha256").update(raw).digest("hex");
const newRaw = () => `wyt_${randomBytes(32).toString("base64url")}`;

async function newUser(label: string) {
  const id = `test-mcp-${label}-${run}`;
  await db.insert(user).values({ id, name: label, email: `mcp-${label}-${run}@example.test` });
  userIds.push(id);
  return id;
}

async function newWorkspace(name: string, userId: string) {
  const ws = await createWorkspaceWithOwner(db, { name: `${name} ${run}`, userId });
  workspaceIds.push(ws.id);
  return ws;
}

async function newToken(workspaceId: string, userId: string, expiresAt: Date | null = null) {
  const raw = newRaw();
  const { id } = await createApiToken(db, {
    workspaceId,
    userId,
    name: "Claude Code",
    tokenHash: hash(raw),
    expiresAt,
  });
  return { id, raw };
}

let admin: string;
let member: string;
let wsA: WorkspaceRow;
let wsB: WorkspaceRow;

beforeAll(async () => {
  admin = await newUser("admin");
  member = await newUser("member");
  wsA = await newWorkspace("MCP A", admin);
  wsB = await newWorkspace("MCP B", member);
  await db.insert(workspaceMember).values({ workspaceId: wsA.id, userId: member, role: "admin" });
});

afterAll(async () => {
  if (clientIds.length)
    await db.delete(oauthClient).where(inArray(oauthClient.clientId, clientIds));
  await db.delete(workspace).where(inArray(workspace.id, workspaceIds));
  await db.delete(user).where(inArray(user.id, userIds));
  await db.$client.end();
});

describe("API-Tokens", () => {
  it("speichert nur den Hash und meldet die handelnde Person samt Rolle", async () => {
    const { id, raw } = await newToken(wsA.id, admin);
    const [row] = await db.select().from(apiToken).where(eq(apiToken.id, id));
    expect(row!.tokenHash).toBe(hash(raw));
    expect(JSON.stringify(row)).not.toContain(raw);

    const actor = await authenticateApiToken(db, hash(raw));
    expect(actor).toMatchObject({
      tokenId: `api:${id}`,
      kind: "api",
      userId: admin,
      workspaceId: wsA.id,
      workspaceRole: "owner",
    });
    expect(await authenticateApiToken(db, hash(newRaw()))).toBeNull();
    // Zuletzt benutzt ist gesetzt
    const [used] = await db.select().from(apiToken).where(eq(apiToken.id, id));
    expect(used!.lastUsedAt).not.toBeNull();
  });

  it("Widerruf greift sofort und nur im eigenen Workspace", async () => {
    const { id, raw } = await newToken(wsA.id, admin);
    expect(await revokeApiToken(db, wsB.id, id)).toBe(false);
    expect(await authenticateApiToken(db, hash(raw))).not.toBeNull();
    expect(await revokeApiToken(db, wsA.id, id)).toBe(true);
    expect(await authenticateApiToken(db, hash(raw))).toBeNull();
    expect(await revokeApiToken(db, wsA.id, id)).toBe(false);
  });

  it("abgelaufene Tokens gelten nicht", async () => {
    const { raw } = await newToken(wsA.id, admin, new Date(Date.now() - 1000));
    expect(await authenticateApiToken(db, hash(raw))).toBeNull();
    const { raw: later } = await newToken(wsA.id, admin, new Date(Date.now() + 60_000));
    expect(await authenticateApiToken(db, hash(later))).not.toBeNull();
  });

  it("Rolle kommt bei jedem Aufruf aus der Datenbank; entfernte Mitglieder verlieren den Zugang", async () => {
    const { raw } = await newToken(wsA.id, member);
    expect((await authenticateApiToken(db, hash(raw)))?.workspaceRole).toBe("admin");
    await setMemberRole(db, wsA.id, member, "guest");
    expect((await authenticateApiToken(db, hash(raw)))?.workspaceRole).toBe("guest");
    await removeMember(db, wsA.id, member);
    expect(await authenticateApiToken(db, hash(raw))).toBeNull();
    await db.insert(workspaceMember).values({ workspaceId: wsA.id, userId: member, role: "admin" });
  });

  it("gesperrter Workspace: kein Zugang, entsperrt wieder", async () => {
    const { raw } = await newToken(wsB.id, member);
    await db.update(workspace).set({ lockedAt: new Date() }).where(eq(workspace.id, wsB.id));
    expect(await authenticateApiToken(db, hash(raw))).toBeNull();
    await db.update(workspace).set({ lockedAt: null }).where(eq(workspace.id, wsB.id));
    expect(await authenticateApiToken(db, hash(raw))).not.toBeNull();
  });

  it("höchstens mcpTokensPerWorkspace aktive Tokens; Widerrufene zählen nicht", async () => {
    const ws = await newWorkspace("MCP Limit", admin);
    const ids: string[] = [];
    for (let i = 0; i < TECH_LIMITS.mcpTokensPerWorkspace; i++) {
      ids.push((await newToken(ws.id, admin)).id);
    }
    await expect(newToken(ws.id, admin)).rejects.toBeInstanceOf(LimitError);
    await revokeApiToken(db, ws.id, ids[0]!);
    await expect(newToken(ws.id, admin)).resolves.toBeTruthy();
    const list = await listApiTokens(db, ws.id);
    expect(list).toHaveLength(TECH_LIMITS.mcpTokensPerWorkspace + 1);
    expect(list.every((t) => t.createdBy === "admin")).toBe(true);
    // Andere Workspaces sehen davon nichts
    expect((await listApiTokens(db, wsB.id)).some((t) => ids.includes(t.id))).toBe(false);
  });
});

describe("OAuth-Verbindungen", () => {
  async function connect(userId: string, workspaceId: string, resources = [RESOURCE]) {
    const clientId = `client-${run}-${randomBytes(4).toString("hex")}`;
    clientIds.push(clientId);
    await db.insert(oauthClient).values({
      id: clientId,
      clientId,
      name: "Claude",
      redirectUris: ["https://claude.ai/api/mcp/auth_callback"],
    });
    await setOAuthWorkspace(db, { userId, clientId, workspaceId });
    const raw = randomBytes(32).toString("base64url");
    await db.insert(oauthAccessToken).values({
      id: `at-${clientId}`,
      token: hash(raw),
      clientId,
      userId,
      resources,
      scopes: ["openid"],
      expiresAt: new Date(Date.now() + 3600_000),
      createdAt: new Date(),
    });
    return { clientId, raw };
  }

  it("gilt nur für die eigene Ressource (Audience) und den gewählten Workspace", async () => {
    const { clientId, raw } = await connect(admin, wsA.id);
    expect(await authenticateOAuthAccessToken(db, hash(raw), RESOURCE)).toMatchObject({
      kind: "oauth",
      userId: admin,
      workspaceId: wsA.id,
      workspaceRole: "owner",
    });
    expect(await authenticateOAuthAccessToken(db, hash(raw), "https://andere.example/mcp")).toBe(
      null,
    );
    expect(await listOAuthConnections(db, wsA.id, admin)).toEqual([
      expect.objectContaining({ clientId, name: "Claude" }),
    ]);
    expect(await listOAuthConnections(db, wsB.id, admin)).toEqual([]);
  });

  it("Token ohne Ressource gilt nicht", async () => {
    const { raw } = await connect(admin, wsA.id, []);
    expect(await authenticateOAuthAccessToken(db, hash(raw), RESOURCE)).toBeNull();
  });

  it("Trennen löscht Tokens und Wahl – nur im eigenen Workspace", async () => {
    const { clientId, raw } = await connect(member, wsB.id);
    expect(await revokeOAuthConnection(db, { workspaceId: wsA.id, userId: member, clientId })).toBe(
      false,
    );
    expect(await authenticateOAuthAccessToken(db, hash(raw), RESOURCE)).not.toBeNull();
    expect(await revokeOAuthConnection(db, { workspaceId: wsB.id, userId: member, clientId })).toBe(
      true,
    );
    expect(await authenticateOAuthAccessToken(db, hash(raw), RESOURCE)).toBeNull();
  });

  it("gesperrter Workspace oder entfernte Mitgliedschaft: kein Zugang", async () => {
    const { raw } = await connect(member, wsA.id);
    await db.update(workspace).set({ lockedAt: new Date() }).where(eq(workspace.id, wsA.id));
    expect(await authenticateOAuthAccessToken(db, hash(raw), RESOURCE)).toBeNull();
    await db.update(workspace).set({ lockedAt: null }).where(eq(workspace.id, wsA.id));
    expect(await authenticateOAuthAccessToken(db, hash(raw), RESOURCE)).not.toBeNull();
    await removeMember(db, wsA.id, member);
    expect(await authenticateOAuthAccessToken(db, hash(raw), RESOURCE)).toBeNull();
  });
});
