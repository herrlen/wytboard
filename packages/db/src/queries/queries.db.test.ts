import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../client.js";
import { board, folder, user } from "../schema/index.js";
import {
  acceptInvitation,
  createAsset,
  createBoard,
  createFolder,
  createInvitations,
  createVersion,
  createWorkspaceWithOwner,
  deleteBoardForever,
  deleteFolder,
  findMembership,
  getBoard,
  listBoards,
  listFolders,
  LimitError,
  PURGE_TRASH_LOCK,
  purgeTrash,
  renameBoard,
  restoreBoard,
  setFavorite,
  trashBoard,
  workspaceStorageBytes,
  type WorkspaceRow,
} from "./index.js";
import { eq, inArray, sql } from "drizzle-orm";

const db = createDb(
  process.env.DATABASE_URL ?? "postgres://wytboard:wytboard@localhost:5452/wytboard",
  { max: 2 },
);
const run = Date.now().toString(36);
const userIds: string[] = [];

async function newUser(label: string) {
  const id = `test-${label}-${run}`;
  await db.insert(user).values({ id, name: label, email: `${label}-${run}@example.test` });
  userIds.push(id);
  return { id, email: `${label}-${run}@example.test` };
}

let alice: { id: string; email: string };
let bob: { id: string; email: string };
let wsA: WorkspaceRow;
let wsB: WorkspaceRow;

beforeAll(async () => {
  alice = await newUser("alice");
  bob = await newUser("bob");
  wsA = await createWorkspaceWithOwner(db, { name: `Team A ${run}`, userId: alice.id });
  wsB = await createWorkspaceWithOwner(db, { name: `Team B ${run}`, userId: bob.id });
});

afterAll(async () => {
  // Workspaces hängen per cascade an den Nutzern nicht – explizit löschen.
  const { workspace } = await import("../schema/index.js");
  await db.delete(workspace).where(inArray(workspace.id, [wsA.id, wsB.id]));
  await db.delete(user).where(inArray(user.id, userIds));
});

describe("Mandantentrennung", () => {
  it("listBoards liefert nie Boards eines fremden Workspaces", async () => {
    await createBoard(db, { workspaceId: wsA.id, plan: "free", title: "A1", createdBy: alice.id });
    await createBoard(db, { workspaceId: wsB.id, plan: "free", title: "B1", createdBy: bob.id });
    const a = await listBoards(db, wsA.id, alice.id);
    expect(a.map((b) => b.title)).toEqual(["A1"]);
  });

  it("getBoard findet ein fremdes Board nicht, auch mit bekannter ID", async () => {
    const [b1] = await listBoards(db, wsB.id, bob.id);
    expect(await getBoard(db, wsA.id, b1!.id)).toBeNull();
  });

  it("Schreibzugriffe mit falscher workspaceId ändern nichts", async () => {
    const [b1] = await listBoards(db, wsB.id, bob.id);
    await renameBoard(db, wsA.id, b1!.id, "gekapert");
    await trashBoard(db, wsA.id, b1!.id);
    const fresh = await getBoard(db, wsB.id, b1!.id);
    expect(fresh?.title).toBe("B1");
    expect(fresh?.deletedAt).toBeNull();
  });

  it("Fremdschlüssel verhindert ein Board in einem Ordner eines anderen Workspaces", async () => {
    const fB = await createFolder(db, wsB.id, "Ordner B");
    await expect(
      db.insert(board).values({ workspaceId: wsA.id, folderId: fB.id, title: "quer" }),
    ).rejects.toThrow();
  });

  it("Favorit auf ein fremdes Board scheitert am Fremdschlüssel", async () => {
    const [b1] = await listBoards(db, wsB.id, bob.id);
    await expect(setFavorite(db, wsA.id, alice.id, b1!.id, true)).rejects.toThrow();
  });

  it("findMembership gibt für Nicht-Mitglieder null zurück", async () => {
    expect(await findMembership(db, { slug: wsB.slug }, alice.id)).toBeNull();
    expect((await findMembership(db, { workspaceId: wsA.id }, alice.id))?.role).toBe("owner");
  });
});

describe("Boards", () => {
  it("Free-Plan erlaubt 3 aktive Boards", async () => {
    await createBoard(db, { workspaceId: wsA.id, plan: "free", title: "A2", createdBy: alice.id });
    await createBoard(db, { workspaceId: wsA.id, plan: "free", title: "A3", createdBy: alice.id });
    await expect(
      createBoard(db, { workspaceId: wsA.id, plan: "free", title: "A4", createdBy: alice.id }),
    ).rejects.toBeInstanceOf(LimitError);
  });

  it("Papierkorb gibt einen Platz frei, Wiederherstellen prüft das Limit", async () => {
    const [first] = await listBoards(db, wsA.id, alice.id, { search: "A1" });
    await trashBoard(db, wsA.id, first!.id);
    expect((await listBoards(db, wsA.id, alice.id, { trash: true })).map((b) => b.title)).toEqual([
      "A1",
    ]);
    await createBoard(db, { workspaceId: wsA.id, plan: "free", title: "A5", createdBy: alice.id });
    await expect(restoreBoard(db, wsA.id, "free", first!.id)).rejects.toBeInstanceOf(LimitError);
    await restoreBoard(db, wsA.id, "pro", first!.id);
    expect(await listBoards(db, wsA.id, alice.id, { trash: true })).toHaveLength(0);
  });

  it("endgültig löschen nur aus dem Papierkorb und nur im eigenen Workspace", async () => {
    const active = await createBoard(db, {
      workspaceId: wsB.id,
      plan: "pro",
      title: "aktiv",
      createdBy: bob.id,
    });
    // Aktives Board: nichts gelöscht – Aufrufer dürfen dann auch keine Dateien entfernen
    expect(await deleteBoardForever(db, wsB.id, active.id)).toBe(false);
    expect(await getBoard(db, wsB.id, active.id)).not.toBeNull();
    await trashBoard(db, wsB.id, active.id);
    expect(await deleteBoardForever(db, wsA.id, active.id)).toBe(false);
    expect(await deleteBoardForever(db, wsB.id, active.id)).toBe(true);
    expect(await getBoard(db, wsB.id, active.id)).toBeNull();
    expect(await deleteBoardForever(db, wsB.id, active.id)).toBe(false);
  });

  it("purgeTrash löscht nur, was länger als die Frist im Papierkorb liegt, und nie Vorlagen", async () => {
    const day = 24 * 60 * 60 * 1000;
    const now = Date.now();
    const cutoff = new Date(now - 30 * day);
    const make = async (title: string, deletedAt: Date | null, isTemplate = false) => {
      const b = await createBoard(db, {
        workspaceId: wsB.id,
        plan: "pro",
        title,
        createdBy: bob.id,
        isTemplate,
      });
      await db.update(board).set({ deletedAt }).where(eq(board.id, b.id));
      return b;
    };
    const expired = await make("abgelaufen", new Date(now - 31 * day));
    const borderline = await make("grenze", cutoff);
    const recent = await make("frisch", new Date(now - 29 * day));
    const active = await make("aktiv", null);
    const template = await make("vorlage", new Date(now - 90 * day), true);

    const purged = await purgeTrash(db, cutoff);
    expect(purged).toContainEqual({ workspaceId: wsB.id, boardId: expired.id });
    const ids = purged.map((p) => p.boardId);
    // Genau auf dem Stichtag ist noch nicht „älter als“
    for (const kept of [borderline, recent, active, template]) {
      expect(ids).not.toContain(kept.id);
      expect(await getBoard(db, wsB.id, kept.id)).not.toBeNull();
    }
    expect(await getBoard(db, wsB.id, expired.id)).toBeNull();
    // Ein zweiter Lauf findet nichts mehr (idempotent)
    expect((await purgeTrash(db, cutoff)).map((p) => p.boardId)).not.toContain(expired.id);
    await db
      .delete(board)
      .where(inArray(board.id, [borderline.id, recent.id, active.id, template.id]));
  });

  it("purgeTrash überspringt den Lauf, solange ein anderer die Sperre hält", async () => {
    const b = await createBoard(db, {
      workspaceId: wsB.id,
      plan: "pro",
      title: "gesperrt",
      createdBy: bob.id,
    });
    await db
      .update(board)
      .set({ deletedAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000) })
      .where(eq(board.id, b.id));
    const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(${PURGE_TRASH_LOCK})`);
      // Läuft über die zweite Verbindung des Pools und bekommt die Sperre nicht
      expect(await purgeTrash(db, cutoff)).toEqual([]);
    });
    expect(await getBoard(db, wsB.id, b.id)).not.toBeNull();
    expect((await purgeTrash(db, cutoff)).map((p) => p.boardId)).toContain(b.id);
  });

  it("Speicher je Workspace: Bilder plus Versionen, nur der eigene Workspace", async () => {
    const before = await workspaceStorageBytes(db, wsB.id);
    const b = await createBoard(db, {
      workspaceId: wsB.id,
      plan: "pro",
      title: "S",
      createdBy: bob.id,
    });
    await createAsset(db, {
      id: crypto.randomUUID(),
      workspaceId: wsB.id,
      boardId: b.id,
      path: `${wsB.id}/${b.id}/x.png`,
      mime: "image/png",
      size: 1000,
      uploadedBy: bob.id,
    });
    await createVersion(db, {
      workspaceId: wsB.id,
      boardId: b.id,
      state: new Uint8Array(250),
      kind: "manual",
      shapeCount: 0,
    });
    expect(await workspaceStorageBytes(db, wsB.id)).toBe(before + 1250);
    expect(await workspaceStorageBytes(db, crypto.randomUUID())).toBe(0);
  });

  it("Suche behandelt % und _ wörtlich", async () => {
    expect(await listBoards(db, wsA.id, alice.id, { search: "%" })).toHaveLength(0);
  });

  it("Favoriten-Filter und Ordner löschen", async () => {
    const f = await createFolder(db, wsA.id, "Ordner A");
    const [a2] = await listBoards(db, wsA.id, alice.id, { search: "A2" });
    await db.update(board).set({ folderId: f.id }).where(eq(board.id, a2!.id));
    await setFavorite(db, wsA.id, alice.id, a2!.id, true);
    expect(
      (await listBoards(db, wsA.id, alice.id, { favoritesOnly: true })).map((b) => b.title),
    ).toEqual(["A2"]);
    expect(await listBoards(db, wsA.id, bob.id, { favoritesOnly: true })).toHaveLength(0);
    await deleteFolder(db, wsA.id, f.id);
    expect(await listFolders(db, wsA.id)).toHaveLength(0);
    expect((await getBoard(db, wsA.id, a2!.id))?.folderId).toBeNull();
    expect(await db.select().from(folder).where(eq(folder.id, f.id))).toHaveLength(0);
  });
});

describe("Einladungen", () => {
  it("Annehmen nur mit passender Adresse, danach Mitglied mit eingeladener Rolle", async () => {
    const { invited } = await createInvitations(db, {
      workspaceId: wsA.id,
      role: "member",
      invitedBy: alice.id,
      invites: [{ email: bob.email.toUpperCase(), tokenHash: `hash-${run}` }],
    });
    expect(invited).toEqual([bob.email]);
    expect(
      await acceptInvitation(db, {
        tokenHash: `hash-${run}`,
        userId: alice.id,
        email: alice.email,
      }),
    ).toBeNull();
    expect(
      await acceptInvitation(db, { tokenHash: `hash-${run}`, userId: bob.id, email: bob.email }),
    ).toBe(wsA.slug);
    expect((await findMembership(db, { workspaceId: wsA.id }, bob.id))?.role).toBe("member");
    // Einmal angenommen, gilt der Link nicht mehr.
    expect(
      await acceptInvitation(db, { tokenHash: `hash-${run}`, userId: bob.id, email: bob.email }),
    ).toBeNull();
  });

  it("Mitglieder werden nicht erneut eingeladen", async () => {
    const result = await createInvitations(db, {
      workspaceId: wsA.id,
      role: "member",
      invitedBy: alice.id,
      invites: [{ email: bob.email, tokenHash: `hash2-${run}` }],
    });
    expect(result).toEqual({ invited: [], alreadyMembers: [bob.email] });
  });
});
