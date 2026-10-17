import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { createDb } from "../client.js";
import { user, workspace, workspaceMember } from "../schema/index.js";
import {
  claimWorkspaceDomain,
  createWorkspaceWithOwner,
  findJoinableWorkspace,
  joinWorkspaceByDomain,
  releaseWorkspaceDomain,
  type WorkspaceRow,
} from "./index.js";

const db = createDb(
  process.env.DATABASE_URL ?? "postgres://wytboard:wytboard@localhost:5452/wytboard",
  { max: 2 },
);
const run = Date.now().toString(36);
// Eigene Domain je Lauf: andere Tests nutzen example.test
const DOMAIN = `firma-${run}.example.test`;
const userIds: string[] = [];
const workspaceIds: string[] = [];

async function newUser(label: string, email: string) {
  const id = `test-dom-${label}-${run}`;
  await db.insert(user).values({ id, name: label, email, emailVerified: true });
  userIds.push(id);
  return { id, email };
}

async function newWorkspace(name: string, userId: string) {
  const ws = await createWorkspaceWithOwner(db, { name: `${name} ${run}`, userId });
  workspaceIds.push(ws.id);
  return ws;
}

async function roleOf(workspaceId: string, userId: string) {
  const [row] = await db
    .select({ role: workspaceMember.role })
    .from(workspaceMember)
    .where(and(eq(workspaceMember.workspaceId, workspaceId), eq(workspaceMember.userId, userId)));
  return row?.role ?? null;
}

const asUser = (u: { id: string; email: string }) => ({ userId: u.id, email: u.email });

let admin: { id: string; email: string };
let colleague: { id: string; email: string };
let outsider: { id: string; email: string };
let wsA: WorkspaceRow;
let wsB: WorkspaceRow;

beforeAll(async () => {
  admin = await newUser("admin", `admin@${DOMAIN}`);
  colleague = await newUser("kollegin", `kollegin@${DOMAIN}`);
  outsider = await newUser("fremd", `fremd-${run}@andere-${run}.example.test`);
  wsA = await newWorkspace("Firma A", admin.id);
  wsB = await newWorkspace("Firma B", outsider.id);
});

afterAll(async () => {
  await db.delete(workspace).where(inArray(workspace.id, workspaceIds));
  await db.delete(user).where(inArray(user.id, userIds));
});

describe("Workspace-Domain beanspruchen", () => {
  it("Freemail-Adressen können keine Domain beanspruchen", async () => {
    for (const email of ["len@gmail.com", "a@gmx.de", "b@web.de", "c@mail.t-online.de"]) {
      expect(await claimWorkspaceDomain(db, wsB.id, email)).toEqual({
        ok: false,
        reason: "freemail",
      });
    }
    const [row] = await db.select().from(workspace).where(eq(workspace.id, wsB.id));
    expect(row!.domain).toBeNull();
  });

  it("speichert die Domain der Admin-Adresse klein geschrieben", async () => {
    expect(await claimWorkspaceDomain(db, wsA.id, `Admin@${DOMAIN.toUpperCase()}`)).toEqual({
      ok: true,
      domain: DOMAIN,
    });
    const [row] = await db.select().from(workspace).where(eq(workspace.id, wsA.id));
    expect(row!.domain).toBe(DOMAIN);
  });

  it("eine Domain gehört höchstens einem Workspace", async () => {
    expect(await claimWorkspaceDomain(db, wsB.id, `jemand@${DOMAIN}`)).toEqual({
      ok: false,
      reason: "taken",
    });
    // Erneutes Beanspruchen durch denselben Workspace ist kein Konflikt
    expect((await claimWorkspaceDomain(db, wsA.id, admin.email)).ok).toBe(true);
  });

  it("Datenbank erzwingt Kleinschreibung", async () => {
    await expect(
      db.update(workspace).set({ domain: "GROSS.example.test" }).where(eq(workspace.id, wsB.id)),
    ).rejects.toThrow();
  });
});

describe("Beitritt über die Domain", () => {
  it("Kollegin sieht den Workspace, Fremde nicht", async () => {
    expect(await findJoinableWorkspace(db, asUser(colleague))).toMatchObject({
      id: wsA.id,
      slug: wsA.slug,
    });
    expect(await findJoinableWorkspace(db, asUser(outsider))).toBe(null);
    // Wer schon Mitglied ist, bekommt kein Angebot
    expect(await findJoinableWorkspace(db, asUser(admin))).toBeNull();
  });

  it("Fremde Adresse kann nicht beitreten, auch nicht mit der Workspace-ID", async () => {
    expect(
      await joinWorkspaceByDomain(db, {
        workspaceId: wsA.id,
        userId: outsider.id,
        email: outsider.email,
      }),
    ).toBeNull();
    expect(await roleOf(wsA.id, outsider.id)).toBeNull();
  });

  it("Kollegin tritt als Mitglied bei, danach kein Angebot mehr", async () => {
    expect(
      await joinWorkspaceByDomain(db, {
        workspaceId: wsA.id,
        userId: colleague.id,
        email: colleague.email,
      }),
    ).toMatchObject({ slug: wsA.slug, joined: true, domain: DOMAIN });
    expect(await roleOf(wsA.id, colleague.id)).toBe("member");
    expect(await findJoinableWorkspace(db, asUser(colleague))).toBeNull();
  });

  it("Erneuter Beitritt ändert die Rolle nicht", async () => {
    expect(
      await joinWorkspaceByDomain(db, {
        workspaceId: wsA.id,
        userId: admin.id,
        email: admin.email,
      }),
    ).toMatchObject({ slug: wsA.slug, joined: false });
    expect(await roleOf(wsA.id, admin.id)).toBe("owner");
  });

  it("Ausschalten löscht die Domain, danach ist kein Beitritt mehr möglich", async () => {
    const late = await newUser("spaet", `spaet@${DOMAIN}`);
    expect(await findJoinableWorkspace(db, asUser(late))).not.toBeNull();
    await releaseWorkspaceDomain(db, wsA.id);
    const [row] = await db.select().from(workspace).where(eq(workspace.id, wsA.id));
    expect(row!.domain).toBeNull();
    expect(await findJoinableWorkspace(db, asUser(late))).toBeNull();
    expect(
      await joinWorkspaceByDomain(db, { workspaceId: wsA.id, userId: late.id, email: late.email }),
    ).toBeNull();
    // Bestehende Mitglieder bleiben
    expect(await roleOf(wsA.id, colleague.id)).toBe("member");
    // Freigegebene Domain kann ein anderer Workspace beanspruchen
    expect((await claimWorkspaceDomain(db, wsB.id, `x@${DOMAIN}`)).ok).toBe(true);
    await releaseWorkspaceDomain(db, wsB.id);
  });
});
