import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../client.js";
import { user, workspace, workspaceMember } from "../schema/index.js";
import {
  createBoard,
  createShareLink,
  createWorkspaceWithOwner,
  findShareLink,
  getBoardMemberRole,
  activeShareLinkRole,
  isShareLinkActive,
  listBoardPeople,
  listShareLinks,
  removeBoardMemberRole,
  revokeShareLink,
  setBoardMemberRole,
  trashBoard,
  type WorkspaceRow,
} from "./index.js";

const db = createDb(
  process.env.DATABASE_URL ?? "postgres://wytboard:wytboard@localhost:5452/wytboard",
  { max: 2 },
);
const run = `share-${Date.now().toString(36)}`;
const userIds: string[] = [];
let wsA: WorkspaceRow;
let wsB: WorkspaceRow;
let ownerA: string;
let memberA: string;
let ownerB: string;
let boardA: string;

async function newUser(label: string) {
  const id = `test-${label}-${run}`;
  await db.insert(user).values({ id, name: label, email: `${label}-${run}@example.test` });
  userIds.push(id);
  return id;
}

beforeAll(async () => {
  ownerA = await newUser("a");
  memberA = await newUser("m");
  ownerB = await newUser("b");
  wsA = await createWorkspaceWithOwner(db, { name: `Share A ${run}`, userId: ownerA });
  wsB = await createWorkspaceWithOwner(db, { name: `Share B ${run}`, userId: ownerB });
  await db.insert(workspaceMember).values({ workspaceId: wsA.id, userId: memberA, role: "member" });
  boardA = (
    await createBoard(db, { workspaceId: wsA.id, plan: "free", title: "S", createdBy: ownerA })
  ).id;
});

afterAll(async () => {
  await db.delete(workspace).where(inArray(workspace.id, [wsA.id, wsB.id]));
  await db.delete(user).where(inArray(user.id, userIds));
});

describe("Share-Links", () => {
  it("findet aktive Links per Hash, nicht nach dem Widerruf", async () => {
    const link = await createShareLink(db, {
      id: crypto.randomUUID(),
      workspaceId: wsA.id,
      boardId: boardA,
      tokenHash: `hash-${run}-1`,
      role: "viewer",
      createdBy: ownerA,
    });
    expect((await findShareLink(db, `hash-${run}-1`))?.link.id).toBe(link.id);
    expect(await listShareLinks(db, wsA.id, boardA)).toHaveLength(1);
    expect(await isShareLinkActive(db, wsA.id, link.id)).toBe(true);
    expect(await activeShareLinkRole(db, wsA.id, boardA, link.id)).toBe("viewer");
    expect(await activeShareLinkRole(db, wsB.id, boardA, link.id)).toBeNull();
    expect(await activeShareLinkRole(db, wsA.id, crypto.randomUUID(), link.id)).toBeNull();

    // Fremder Workspace kann nicht widerrufen
    await revokeShareLink(db, wsB.id, boardA, link.id);
    expect(await isShareLinkActive(db, wsA.id, link.id)).toBe(true);

    await revokeShareLink(db, wsA.id, boardA, link.id);
    expect(await findShareLink(db, `hash-${run}-1`)).toBeNull();
    expect(await isShareLinkActive(db, wsA.id, link.id)).toBe(false);
    expect(await activeShareLinkRole(db, wsA.id, boardA, link.id)).toBeNull();
    expect(await listShareLinks(db, wsA.id, boardA)).toHaveLength(0);
  });

  it("Mandantentrennung: Link nur am Board im eigenen Workspace", async () => {
    await expect(
      createShareLink(db, {
        id: crypto.randomUUID(),
        workspaceId: wsB.id,
        boardId: boardA,
        tokenHash: `hash-${run}-x`,
        role: "editor",
        createdBy: ownerB,
      }),
    ).rejects.toThrow();
    expect(await listShareLinks(db, wsB.id, boardA)).toHaveLength(0);
  });

  it("Links auf Boards im Papierkorb gelten nicht", async () => {
    const b = (
      await createBoard(db, { workspaceId: wsA.id, plan: "free", title: "T", createdBy: ownerA })
    ).id;
    await createShareLink(db, {
      id: crypto.randomUUID(),
      workspaceId: wsA.id,
      boardId: b,
      tokenHash: `hash-${run}-t`,
      role: "editor",
      createdBy: ownerA,
    });
    await trashBoard(db, wsA.id, b);
    expect(await findShareLink(db, `hash-${run}-t`)).toBeNull();
  });
});

describe("Board-Rollen", () => {
  it("setzt, liest und entfernt die Rolle eines Mitglieds", async () => {
    expect(await getBoardMemberRole(db, wsA.id, boardA, memberA)).toBeNull();
    expect(await setBoardMemberRole(db, wsA.id, boardA, memberA, "viewer")).toBe(true);
    expect(await getBoardMemberRole(db, wsA.id, boardA, memberA)).toBe("viewer");
    await setBoardMemberRole(db, wsA.id, boardA, memberA, "editor");
    expect(await getBoardMemberRole(db, wsA.id, boardA, memberA)).toBe("editor");
    const people = await listBoardPeople(db, wsA.id, boardA);
    expect(people.find((p) => p.userId === memberA)?.boardRole).toBe("editor");
    await removeBoardMemberRole(db, wsA.id, boardA, memberA);
    expect(await getBoardMemberRole(db, wsA.id, boardA, memberA)).toBeNull();
  });

  it("Nicht-Mitglieder bekommen keine Board-Rolle; fremde Workspaces lesen nichts", async () => {
    expect(await setBoardMemberRole(db, wsA.id, boardA, ownerB, "editor")).toBe(false);
    await setBoardMemberRole(db, wsA.id, boardA, memberA, "viewer");
    expect(await getBoardMemberRole(db, wsB.id, boardA, memberA)).toBeNull();
    expect(await listBoardPeople(db, wsB.id, boardA)).not.toContainEqual(
      expect.objectContaining({ userId: memberA }),
    );
  });
});
