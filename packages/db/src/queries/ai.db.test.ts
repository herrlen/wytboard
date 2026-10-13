import { inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "../client.js";
import { user, workspace } from "../schema/index.js";
import {
  aiCreditsUsed,
  createWorkspaceWithOwner,
  getAiKeyEncrypted,
  getAiSettings,
  recordAiUsage,
  setAiEnabled,
  setAiKey,
  type WorkspaceRow,
} from "./index.js";

const db = createDb(
  process.env.DATABASE_URL ?? "postgres://wytboard:wytboard@localhost:5452/wytboard",
  { max: 2 },
);
const run = `ai-${Date.now().toString(36)}`;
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
  wsA = await createWorkspaceWithOwner(db, { name: `Ai A ${run}`, userId: ownerA });
  wsB = await createWorkspaceWithOwner(db, { name: `Ai B ${run}`, userId: ownerB });
});

afterAll(async () => {
  await db.delete(workspace).where(inArray(workspace.id, [wsA.id, wsB.id]));
  await db.delete(user).where(inArray(user.id, userIds));
});

describe("KI-Einstellungen und Verbrauch", () => {
  it("ist standardmäßig aus, ohne Schlüssel", async () => {
    expect(await getAiSettings(db, wsA.id)).toMatchObject({
      enabled: false,
      hasKey: false,
      keyHint: null,
      enabledAt: null,
    });
    expect(await getAiKeyEncrypted(db, wsA.id)).toBeNull();
  });

  it("speichert Schlüssel und Opt-in nur im eigenen Workspace; Entfernen schaltet aus", async () => {
    await setAiKey(db, wsA.id, { encrypted: "v1.abc", hint: "wxyz" });
    await setAiEnabled(db, wsA.id, ownerA, true);
    const a = await getAiSettings(db, wsA.id);
    expect(a).toMatchObject({ enabled: true, hasKey: true, keyHint: "wxyz" });
    expect(a!.enabledAt).toBeInstanceOf(Date);
    expect(JSON.stringify(a)).not.toContain("v1.abc");
    expect(await getAiKeyEncrypted(db, wsA.id)).toBe("v1.abc");
    const [row] = await db
      .select({ by: workspace.aiEnabledBy })
      .from(workspace)
      .where(inArray(workspace.id, [wsA.id]));
    expect(row!.by).toBe(ownerA);
    expect(await getAiSettings(db, wsB.id)).toMatchObject({ enabled: false, hasKey: false });
    expect(await getAiKeyEncrypted(db, wsB.id)).toBeNull();
    await setAiKey(db, wsA.id, null);
    expect(await getAiSettings(db, wsA.id)).toMatchObject({ enabled: false, hasKey: false });
  });

  it("zählt Credits je Workspace und Monat", async () => {
    expect(await aiCreditsUsed(db, wsA.id, "2026-01")).toBe(0);
    await recordAiUsage(db, wsA.id, { inputTokens: 10, outputTokens: 5 }, "2026-01");
    const n = await recordAiUsage(db, wsA.id, { inputTokens: 1, outputTokens: 1 }, "2026-01");
    expect(n).toBe(2);
    expect(await aiCreditsUsed(db, wsA.id, "2026-01")).toBe(2);
    expect(await aiCreditsUsed(db, wsA.id, "2026-02")).toBe(0);
    expect(await aiCreditsUsed(db, wsB.id, "2026-01")).toBe(0);
  });
});
