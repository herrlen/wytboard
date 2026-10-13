import { inArray } from "drizzle-orm";
import { TECH_LIMITS } from "@wytboard/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../client.js";
import { user, workspace } from "../schema/index.js";
import {
  createBoard,
  createComment,
  createVersion,
  createWorkspaceWithOwner,
  deleteComment,
  getVersionState,
  listComments,
  listVersions,
  saveBoardDocument,
  setCommentResolved,
  updateComment,
  type WorkspaceRow,
} from "./index.js";

const db = createDb(
  process.env.DATABASE_URL ?? "postgres://wytboard:wytboard@localhost:5452/wytboard",
  { max: 2 },
);
const run = `cmt-${Date.now().toString(36)}`;
const userIds: string[] = [];
let wsA: WorkspaceRow;
let wsB: WorkspaceRow;
let boardA: string;
let boardB: string;
let ownerA: string;

async function newUser(label: string) {
  const id = `test-${label}-${run}`;
  await db.insert(user).values({ id, name: label, email: `${label}-${run}@example.test` });
  userIds.push(id);
  return id;
}

beforeAll(async () => {
  ownerA = await newUser("a");
  const ownerB = await newUser("b");
  wsA = await createWorkspaceWithOwner(db, { name: `Cmt A ${run}`, userId: ownerA });
  wsB = await createWorkspaceWithOwner(db, { name: `Cmt B ${run}`, userId: ownerB });
  boardA = (
    await createBoard(db, { workspaceId: wsA.id, plan: "free", title: "A", createdBy: ownerA })
  ).id;
  boardB = (
    await createBoard(db, { workspaceId: wsB.id, plan: "free", title: "B", createdBy: ownerB })
  ).id;
});

afterAll(async () => {
  await db.delete(workspace).where(inArray(workspace.id, [wsA.id, wsB.id]));
  await db.delete(user).where(inArray(user.id, userIds));
});

describe("Kommentare", () => {
  it("Thread, Antwort, Bearbeiten nur eigene, Auflösen, Löschen", async () => {
    const root = await createComment(db, {
      workspaceId: wsA.id,
      boardId: boardA,
      shapeId: "s1",
      x: 10,
      y: 20,
      body: "Hallo @[b](x)",
      mentions: ["x"],
      actor: { userId: ownerA },
    });
    expect(root).toBeTruthy();
    const guest = { guestId: "guest:abc", guestName: "Gina" };
    const reply = await createComment(db, {
      workspaceId: wsA.id,
      boardId: boardA,
      threadId: root!,
      x: 0,
      y: 0,
      body: "Antwort",
      mentions: [],
      actor: guest,
    });
    expect(reply).toBeTruthy();
    // Antwort auf eine Antwort gibt es nicht
    expect(
      await createComment(db, {
        workspaceId: wsA.id,
        boardId: boardA,
        threadId: reply!,
        x: 0,
        y: 0,
        body: "tief",
        mentions: [],
        actor: guest,
      }),
    ).toBeNull();

    const list = await listComments(db, wsA.id, boardA);
    expect(list.map((c) => c.body)).toEqual(["Hallo @[b](x)", "Antwort"]);
    expect(list[0]).toMatchObject({ authorName: "a", shapeId: "s1", mentions: ["x"] });
    expect(list[1]).toMatchObject({ guestName: "Gina", threadId: root });

    expect(await updateComment(db, wsA.id, boardA, reply!, { userId: ownerA }, "x", [])).toBe(
      false,
    );
    expect(await updateComment(db, wsA.id, boardA, reply!, guest, "neu", [])).toBe(true);
    expect(await setCommentResolved(db, wsA.id, boardA, reply!, ownerA)).toBe(false);
    expect(await setCommentResolved(db, wsA.id, boardA, root!, ownerA)).toBe(true);
    expect((await listComments(db, wsA.id, boardA))[0]!.resolvedAt).toBeTruthy();

    expect(await deleteComment(db, wsA.id, boardA, root!, guest, false)).toBe(false);
    expect(await deleteComment(db, wsA.id, boardA, root!, guest, true)).toBe(true);
    // Antworten fallen mit weg
    expect(await listComments(db, wsA.id, boardA)).toHaveLength(0);
  });

  it("Mandantentrennung: fremder Workspace sieht und ändert nichts", async () => {
    const id = await createComment(db, {
      workspaceId: wsA.id,
      boardId: boardA,
      x: 0,
      y: 0,
      body: "geheim",
      mentions: [],
      actor: { userId: ownerA },
    });
    expect(await listComments(db, wsB.id, boardA)).toHaveLength(0);
    expect(await setCommentResolved(db, wsB.id, boardA, id!, "x")).toBe(false);
    expect(await deleteComment(db, wsB.id, boardB, id!, { userId: ownerA }, true)).toBe(false);
    await expect(
      createComment(db, {
        workspaceId: wsB.id,
        boardId: boardA,
        x: 0,
        y: 0,
        body: "fremd",
        mentions: [],
        actor: { userId: ownerA },
      }),
    ).rejects.toThrow();
  });
});

describe("Versionen", () => {
  it("stündlich beim Speichern, manuell, Abruf nur im eigenen Workspace", async () => {
    const t0 = new Date("2026-10-13T10:00:00Z");
    const save = (bytes: number[], now: Date) =>
      saveBoardDocument(db, wsA.id, boardA, () => new Uint8Array(bytes), {
        snapshot: { countShapes: (s) => s.length, now },
      });
    await save([1], t0);
    await save([1, 2], new Date(t0.getTime() + 10 * 60_000));
    expect(await listVersions(db, wsA.id, boardA)).toHaveLength(1);
    await save([1, 2, 3], new Date(Date.now() + TECH_LIMITS.versionSnapshotIntervalMs + 1));
    const versions = await listVersions(db, wsA.id, boardA);
    expect(versions).toHaveLength(2);
    expect(versions.every((v) => v.kind === "auto")).toBe(true);

    const manual = await createVersion(db, {
      workspaceId: wsA.id,
      boardId: boardA,
      state: new Uint8Array([9]),
      kind: "manual",
      label: "Vor dem Workshop",
      createdBy: ownerA,
      shapeCount: 1,
    });
    const top = (await listVersions(db, wsA.id, boardA))[0]!;
    expect(top).toMatchObject({ id: manual, label: "Vor dem Workshop", createdByName: "a" });
    expect([...(await getVersionState(db, wsA.id, boardA, manual!))!]).toEqual([9]);
    expect(await getVersionState(db, wsB.id, boardA, manual!)).toBeNull();
    expect(await listVersions(db, wsB.id, boardA)).toHaveLength(0);
  });
});
