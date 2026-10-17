import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { usageMonth } from "@wytboard/shared";
import { createDb } from "../client.js";
import {
  aiUsage,
  asset,
  board,
  boardDocument,
  comment,
  folder,
  invitation,
  session,
  shareLink,
  user,
  workspace,
  workspaceMember,
} from "../schema/index.js";
import {
  ADMIN_PAGE_SIZE,
  createWorkspaceWithOwner,
  deleteWorkspaceForAdmin,
  findJoinableWorkspace,
  findShareLink,
  isWorkspaceLocked,
  listWorkspacesForAdmin,
  platformTotalsForAdmin,
  setWorkspaceLockedForAdmin,
  type WorkspaceRow,
} from "./index.js";

const db = createDb(
  process.env.DATABASE_URL ?? "postgres://wytboard:wytboard@localhost:5452/wytboard",
  { max: 2 },
);
const run = `adm${Date.now().toString(36)}`;
const DOMAIN = `${run}.example.test`;
const SECRET_TITLE = `Geheimer Boardtitel ${run}`;
const SECRET_COMMENT = `Geheimer Kommentar ${run}`;
const userIds: string[] = [];
const workspaceIds: string[] = [];

async function newUser(label: string, email = `${label}-${run}@example.test`) {
  const id = `test-adm-${label}-${run}`;
  await db.insert(user).values({ id, name: `Name ${label}`, email, emailVerified: true });
  userIds.push(id);
  return id;
}

let owner: string;
let member: string;
let wsA: WorkspaceRow;
let wsB: WorkspaceRow;

beforeAll(async () => {
  owner = await newUser("owner", `owner@${DOMAIN}`);
  member = await newUser("member");
  wsA = await createWorkspaceWithOwner(db, { name: `Admin A ${run}`, userId: owner });
  wsB = await createWorkspaceWithOwner(db, { name: `Admin B ${run}`, userId: member });
  workspaceIds.push(wsA.id, wsB.id);
  await db.update(workspace).set({ domain: DOMAIN }).where(eq(workspace.id, wsA.id));
  await db.insert(workspaceMember).values({ workspaceId: wsA.id, userId: member, role: "member" });
  await db.insert(invitation).values({
    workspaceId: wsA.id,
    email: `neu-${run}@example.test`,
    tokenHash: `adm-invite-${run}`,
    expiresAt: new Date(Date.now() + 86_400_000),
  });
  const [f] = await db.insert(folder).values({ workspaceId: wsA.id, name: "Ordner" }).returning();
  const boards = await db
    .insert(board)
    .values([
      { workspaceId: wsA.id, folderId: f!.id, title: SECRET_TITLE, createdBy: owner },
      { workspaceId: wsA.id, title: "zwei", createdBy: owner },
      { workspaceId: wsA.id, title: "weg", createdBy: owner, deletedAt: new Date() },
      { workspaceId: wsA.id, title: "vorlage", createdBy: owner, isTemplate: true },
    ])
    .returning();
  const first = boards[0]!;
  await db
    .insert(boardDocument)
    .values({ boardId: first.id, workspaceId: wsA.id, state: new Uint8Array([1, 2, 3]) });
  await db.insert(asset).values([
    { workspaceId: wsA.id, boardId: first.id, path: "a.png", mime: "image/png", size: 1000 },
    { workspaceId: wsA.id, boardId: first.id, path: "b.png", mime: "image/png", size: 2500 },
  ]);
  await db
    .insert(comment)
    .values({ workspaceId: wsA.id, boardId: first.id, body: SECRET_COMMENT, authorId: owner });
  await db.insert(shareLink).values({
    workspaceId: wsA.id,
    boardId: first.id,
    tokenHash: `adm-share-${run}`,
    role: "viewer",
  });
  await db.insert(aiUsage).values([
    { workspaceId: wsA.id, month: usageMonth(), credits: 7 },
    { workspaceId: wsA.id, month: "2000-01", credits: 99 },
  ]);
  await db.insert(session).values({
    id: `adm-session-${run}`,
    token: `adm-session-token-${run}`,
    userId: owner,
    expiresAt: new Date(Date.now() + 86_400_000),
  });
});

afterAll(async () => {
  await db.delete(workspace).where(inArray(workspace.id, workspaceIds));
  await db.delete(user).where(inArray(user.id, userIds));
});

describe("listWorkspacesForAdmin", () => {
  it("zählt Mitglieder, Einladungen, Boards, Speicher und KI, mit Owner-Kontakt", async () => {
    const { total, rows } = await listWorkspacesForAdmin(db, { q: `Admin A ${run}` });
    expect(total).toBe(1);
    expect(rows[0]).toMatchObject({
      id: wsA.id,
      slug: wsA.slug,
      domain: DOMAIN,
      plan: "free",
      lockedAt: null,
      ownerName: "Name owner",
      ownerEmail: `owner@${DOMAIN}`,
      members: 2,
      pendingInvites: 1,
      boards: 2,
      boardsInTrash: 1,
      assetBytes: 3500,
      aiCreditsThisMonth: 7,
    });
    expect(rows[0]!.lastActivity).toBeInstanceOf(Date);
    expect(rows[0]!.createdAt).toBeInstanceOf(Date);
  });

  it("liefert nur Kennzahlen – keine Titel, Kommentare oder Dateipfade", async () => {
    const result = await listWorkspacesForAdmin(db, { q: run });
    expect(Object.keys(result.rows[0]!).sort()).toEqual(
      [
        "aiCreditsThisMonth",
        "assetBytes",
        "boards",
        "boardsInTrash",
        "createdAt",
        "domain",
        "id",
        "lastActivity",
        "lockedAt",
        "members",
        "name",
        "ownerEmail",
        "ownerName",
        "pendingInvites",
        "plan",
        "slug",
      ].sort(),
    );
    const json = JSON.stringify(result);
    expect(json).not.toContain(SECRET_TITLE);
    expect(json).not.toContain(SECRET_COMMENT);
    expect(json).not.toContain("a.png");
  });

  it("sucht in Name, Slug, Domain und Owner-E-Mail, neueste zuerst", async () => {
    expect((await listWorkspacesForAdmin(db, { q: wsB.slug })).rows.map((r) => r.id)).toEqual([
      wsB.id,
    ]);
    expect((await listWorkspacesForAdmin(db, { q: DOMAIN })).rows.map((r) => r.id)).toEqual([
      wsA.id,
    ]);
    expect(
      (await listWorkspacesForAdmin(db, { q: `OWNER@${DOMAIN}` })).rows.map((r) => r.id),
    ).toEqual([wsA.id]);
    const both = await listWorkspacesForAdmin(db, { q: run });
    expect(both.rows.map((r) => r.id)).toEqual([wsB.id, wsA.id]);
  });

  it("behandelt % und _ in der Suche wörtlich, Seiten jenseits des Endes sind leer", async () => {
    expect((await listWorkspacesForAdmin(db, { q: `${run}%` })).total).toBe(0);
    const far = await listWorkspacesForAdmin(db, { q: run, page: 2 });
    expect(far.total).toBe(2);
    expect(far.rows).toEqual([]);
    expect(ADMIN_PAGE_SIZE).toBe(50);
  });
});

describe("platformTotalsForAdmin", () => {
  it("zählt Workspaces, Personen, Boards ohne Papierkorb/Vorlagen und aktive Personen", async () => {
    const totals = await platformTotalsForAdmin(db);
    expect(totals.workspaces).toBeGreaterThanOrEqual(2);
    expect(totals.users).toBeGreaterThanOrEqual(2);
    expect(totals.boards).toBeGreaterThanOrEqual(2);
    expect(totals.activeUsers7d).toBeGreaterThanOrEqual(1);
  });
});

describe("Sperren", () => {
  it("sperrt: Share-Links und Domain-Beitritt sind zu, Entsperren stellt alles wieder her", async () => {
    const outsider = await newUser("kollege", `kollege@${DOMAIN}`);
    expect(await isWorkspaceLocked(db, wsA.id)).toBe(false);
    expect(await findShareLink(db, `adm-share-${run}`)).not.toBeNull();
    expect(
      (await findJoinableWorkspace(db, { userId: outsider, email: `kollege@${DOMAIN}` }))?.id,
    ).toBe(wsA.id);

    expect(await setWorkspaceLockedForAdmin(db, wsA.id, true)).toBe(true);
    expect(await isWorkspaceLocked(db, wsA.id)).toBe(true);
    expect(await isWorkspaceLocked(db, wsB.id)).toBe(false);
    expect(await findShareLink(db, `adm-share-${run}`)).toBeNull();
    expect(
      await findJoinableWorkspace(db, { userId: outsider, email: `kollege@${DOMAIN}` }),
    ).toBeNull();
    expect((await listWorkspacesForAdmin(db, { q: wsA.slug })).rows[0]!.lockedAt).toBeInstanceOf(
      Date,
    );

    await setWorkspaceLockedForAdmin(db, wsA.id, false);
    expect(await isWorkspaceLocked(db, wsA.id)).toBe(false);
    expect(await findShareLink(db, `adm-share-${run}`)).not.toBeNull();
  });

  it("unbekannter Workspace gilt als gesperrt", async () => {
    expect(await isWorkspaceLocked(db, crypto.randomUUID())).toBe(true);
    expect(await setWorkspaceLockedForAdmin(db, crypto.randomUUID(), true)).toBe(false);
  });
});

describe("deleteWorkspaceForAdmin", () => {
  it("löscht nur mit exakt passendem Slug, samt allem, was daran hängt", async () => {
    expect(await deleteWorkspaceForAdmin(db, wsA.id, "")).toBe(false);
    expect(await deleteWorkspaceForAdmin(db, wsA.id, wsB.slug)).toBe(false);
    expect(await deleteWorkspaceForAdmin(db, wsA.id, wsA.slug.toUpperCase())).toBe(false);
    expect(await isWorkspaceLocked(db, wsA.id)).toBe(false);

    expect(await deleteWorkspaceForAdmin(db, wsA.id, wsA.slug)).toBe(true);
    expect(await isWorkspaceLocked(db, wsA.id)).toBe(true); // gibt es nicht mehr
    for (const table of [board, asset, comment, shareLink, workspaceMember, folder, aiUsage]) {
      const rows = await db.select().from(table).where(eq(table.workspaceId, wsA.id));
      expect(rows).toEqual([]);
    }
    // Konten bleiben, der andere Workspace auch
    expect(await db.select().from(user).where(eq(user.id, owner))).toHaveLength(1);
    expect(await isWorkspaceLocked(db, wsB.id)).toBe(false);
  });
});
