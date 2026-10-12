import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../client.js";
import { board, user, workspace } from "../schema/index.js";
import {
  createAsset,
  createBoard,
  createWorkspaceWithOwner,
  findAssetWorkspace,
  getAsset,
  getBoardDocument,
  saveBoardDocument,
  setBoardThumbnail,
  trashBoard,
  type WorkspaceRow,
} from "./index.js";

const db = createDb(
  process.env.DATABASE_URL ?? "postgres://wytboard:wytboard@localhost:5452/wytboard",
  { max: 2 },
);
const run = `doc-${Date.now().toString(36)}`;
const userIds: string[] = [];
let wsA: WorkspaceRow;
let wsB: WorkspaceRow;
let boardA: string;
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
  wsA = await createWorkspaceWithOwner(db, { name: `Doc A ${run}`, userId: ownerA });
  wsB = await createWorkspaceWithOwner(db, { name: `Doc B ${run}`, userId: ownerB });
  boardA = (
    await createBoard(db, { workspaceId: wsA.id, plan: "free", title: "A", createdBy: ownerA })
  ).id;
});

afterAll(async () => {
  await db.delete(workspace).where(inArray(workspace.id, [wsA.id, wsB.id]));
  await db.delete(user).where(inArray(user.id, userIds));
});

describe("Board-Dokumente", () => {
  it("speichert, führt zusammen und lädt wieder", async () => {
    expect(await getBoardDocument(db, wsA.id, boardA)).toBeNull();
    expect(await saveBoardDocument(db, wsA.id, boardA, () => new Uint8Array([1, 2]))).toBe(true);
    // merge bekommt den gespeicherten Stand
    await saveBoardDocument(
      db,
      wsA.id,
      boardA,
      (current) => new Uint8Array([...(current ?? []), 3]),
    );
    expect([...((await getBoardDocument(db, wsA.id, boardA)) ?? [])]).toEqual([1, 2, 3]);
  });

  it("Mandantentrennung: fremder Workspace liest und schreibt nichts", async () => {
    expect(await getBoardDocument(db, wsB.id, boardA)).toBeNull();
    expect(await saveBoardDocument(db, wsB.id, boardA, () => new Uint8Array([9]))).toBe(false);
    expect([...((await getBoardDocument(db, wsA.id, boardA)) ?? [])]).toEqual([1, 2, 3]);
  });

  it("parallele Speicherungen gehen nicht verloren", async () => {
    const b = (
      await createBoard(db, { workspaceId: wsA.id, plan: "free", title: "P", createdBy: ownerA })
    ).id;
    const append = (n: number) => (current: Uint8Array | null) =>
      new Uint8Array([...(current ?? []), n]);
    await Promise.all([1, 2, 3, 4].map((n) => saveBoardDocument(db, wsA.id, b, append(n))));
    expect(((await getBoardDocument(db, wsA.id, b)) ?? []).length).toBe(4);
  });

  it("Boards im Papierkorb werden nicht mehr gespeichert", async () => {
    const b = (
      await createBoard(db, { workspaceId: wsA.id, plan: "free", title: "T", createdBy: ownerA })
    ).id;
    await trashBoard(db, wsA.id, b);
    expect(await saveBoardDocument(db, wsA.id, b, () => new Uint8Array([1]))).toBe(false);
  });

  it("setzt das Vorschaubild ohne updatedAt zu ändern", async () => {
    const [before] = await db.select().from(board).where(eq(board.id, boardA));
    await setBoardThumbnail(db, wsA.id, boardA, "/api/boards/x/thumbnail?v=1");
    const [after] = await db.select().from(board).where(eq(board.id, boardA));
    expect(after!.thumbnailUrl).toBe("/api/boards/x/thumbnail?v=1");
    expect(after!.updatedAt.getTime()).toBe(before!.updatedAt.getTime());
    await setBoardThumbnail(db, wsB.id, boardA, "/fremd");
    const [still] = await db.select().from(board).where(eq(board.id, boardA));
    expect(still!.thumbnailUrl).toBe("/api/boards/x/thumbnail?v=1");
  });
});

describe("Assets", () => {
  it("legt an und findet nur im eigenen Workspace", async () => {
    const id = crypto.randomUUID();
    await createAsset(db, {
      id,
      workspaceId: wsA.id,
      boardId: boardA,
      path: `${wsA.id}/${boardA}/${id}.png`,
      mime: "image/png",
      size: 123,
      uploadedBy: ownerA,
    });
    expect(await findAssetWorkspace(db, id)).toBe(wsA.id);
    expect((await getAsset(db, wsA.id, id))?.mime).toBe("image/png");
    expect(await getAsset(db, wsB.id, id)).toBeNull();
  });

  it("ein Asset kann nicht an ein Board eines fremden Workspaces gehängt werden", async () => {
    const id = crypto.randomUUID();
    await expect(
      createAsset(db, {
        id,
        workspaceId: wsB.id,
        boardId: boardA,
        path: "x",
        mime: "image/png",
        size: 1,
        uploadedBy: ownerA,
      }),
    ).rejects.toThrow();
  });
});
