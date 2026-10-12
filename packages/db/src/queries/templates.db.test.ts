import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../client.js";
import { user, workspace } from "../schema/index.js";
import {
  countActiveBoards,
  createBoard,
  createWorkspaceWithOwner,
  deleteTemplate,
  getAsset,
  getBoardDocument,
  listBoardAssets,
  listBoards,
  listTemplates,
  LimitError,
  type WorkspaceRow,
} from "./index.js";

const db = createDb(
  process.env.DATABASE_URL ?? "postgres://wytboard:wytboard@localhost:5452/wytboard",
  { max: 2 },
);
const run = `tpl-${Date.now().toString(36)}`;
const userIds: string[] = [];
let wsA: WorkspaceRow;
let wsB: WorkspaceRow;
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
  wsA = await createWorkspaceWithOwner(db, { name: `Tpl A ${run}`, userId: ownerA });
  wsB = await createWorkspaceWithOwner(db, { name: `Tpl B ${run}`, userId: ownerB });
});

afterAll(async () => {
  await db.delete(workspace).where(inArray(workspace.id, [wsA.id, wsB.id]));
  await db.delete(user).where(inArray(user.id, userIds));
});

describe("Boards mit Inhalt und eigene Vorlagen", () => {
  it("legt Board, Stand und Bilder in einer Transaktion an", async () => {
    const id = crypto.randomUUID();
    const assetId = crypto.randomUUID();
    const created = await createBoard(db, {
      id,
      workspaceId: wsA.id,
      plan: "free",
      title: "Aus Vorlage",
      createdBy: ownerA,
      content: {
        document: new Uint8Array([7, 7]),
        assets: [
          {
            id: assetId,
            path: `${wsA.id}/${id}/${assetId}.png`,
            mime: "image/png",
            size: 3,
            uploadedBy: ownerA,
          },
        ],
      },
    });
    expect(created.id).toBe(id);
    expect(await getBoardDocument(db, wsA.id, id)).toEqual(new Uint8Array([7, 7]));
    expect((await getAsset(db, wsA.id, assetId))?.boardId).toBe(id);
    expect((await listBoardAssets(db, wsA.id, id)).map((a) => a.id)).toEqual([assetId]);
    // Mandantentrennung: aus Workspace B nicht sichtbar
    expect(await getBoardDocument(db, wsB.id, id)).toBeNull();
    expect(await listBoardAssets(db, wsB.id, id)).toEqual([]);
  });

  it("legt nichts an, wenn das Board-Limit greift", async () => {
    // free: 3 Boards – eines existiert schon
    for (const title of ["2", "3"]) {
      await createBoard(db, { workspaceId: wsA.id, plan: "free", title, createdBy: ownerA });
    }
    const id = crypto.randomUUID();
    await expect(
      createBoard(db, {
        id,
        workspaceId: wsA.id,
        plan: "free",
        title: "zu viel",
        createdBy: ownerA,
        content: { document: new Uint8Array([1]) },
      }),
    ).rejects.toBeInstanceOf(LimitError);
    expect(await getBoardDocument(db, wsA.id, id)).toBeNull();
  });

  it("Vorlagen zählen nicht zum Limit und erscheinen nicht im Dashboard", async () => {
    const tpl = await createBoard(db, {
      workspaceId: wsA.id,
      plan: "free",
      title: "Unsere Retro",
      createdBy: ownerA,
      isTemplate: true,
      content: { document: new Uint8Array([1, 2, 3]), thumbnailUrl: "/x.webp" },
    });
    expect(await countActiveBoards(db, wsA.id)).toBe(3);
    expect((await listBoards(db, wsA.id, ownerA)).map((b) => b.id)).not.toContain(tpl.id);
    expect(await listTemplates(db, wsA.id)).toEqual([
      { id: tpl.id, title: "Unsere Retro", thumbnailUrl: "/x.webp", updatedAt: tpl.updatedAt },
    ]);
    expect(await listTemplates(db, wsB.id)).toEqual([]);
  });

  it("löscht nur Vorlagen und nur im eigenen Workspace", async () => {
    const [tpl] = await listTemplates(db, wsA.id);
    const [normal] = await listBoards(db, wsA.id, ownerA);
    expect(await deleteTemplate(db, wsB.id, tpl!.id)).toBe(false);
    expect(await deleteTemplate(db, wsA.id, normal!.id)).toBe(false);
    expect(await deleteTemplate(db, wsA.id, tpl!.id)).toBe(true);
    expect(await listTemplates(db, wsA.id)).toEqual([]);
    expect(await getBoardDocument(db, wsA.id, tpl!.id)).toBeNull();
  });
});
