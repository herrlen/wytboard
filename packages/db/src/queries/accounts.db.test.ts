import { afterAll, describe, expect, it } from "vitest";
import { inArray } from "drizzle-orm";
import { createDb } from "../client.js";
import { account, user } from "../schema/index.js";
import { userHasPassword } from "./index.js";

const db = createDb(
  process.env.DATABASE_URL ?? "postgres://wytboard:wytboard@localhost:5452/wytboard",
  { max: 2 },
);
const run = Date.now().toString(36);
const userIds: string[] = [];

async function newUser(label: string) {
  const id = `test-pw-${label}-${run}`;
  await db.insert(user).values({ id, name: label, email: `pw-${label}-${run}@example.test` });
  userIds.push(id);
  return id;
}

afterAll(async () => {
  await db.delete(user).where(inArray(user.id, userIds));
});

describe("userHasPassword", () => {
  it("nur Magic Link (kein Konto) → kein Passwort", async () => {
    expect(await userHasPassword(db, await newUser("ohne"))).toBe(false);
  });

  it("nur Google-Konto → kein Passwort", async () => {
    const id = await newUser("google");
    await db
      .insert(account)
      .values({ id: `acc-g-${run}`, userId: id, accountId: "google-sub", providerId: "google" });
    expect(await userHasPassword(db, id)).toBe(false);
  });

  it("Passwort-Konto mit Hash → Passwort vorhanden; ohne Hash nicht", async () => {
    const id = await newUser("mit");
    await db
      .insert(account)
      .values({ id: `acc-c-${run}`, userId: id, accountId: id, providerId: "credential" });
    expect(await userHasPassword(db, id)).toBe(false);
    await db
      .update(account)
      .set({ password: "salt:hash" })
      .where(inArray(account.id, [`acc-c-${run}`]));
    expect(await userHasPassword(db, id)).toBe(true);
  });

  it("fremdes Passwort-Konto zählt nicht", async () => {
    const owner = await newUser("eigner");
    const other = await newUser("andere");
    await db.insert(account).values({
      id: `acc-x-${run}`,
      userId: owner,
      accountId: owner,
      providerId: "credential",
      password: "salt:hash",
    });
    expect(await userHasPassword(db, other)).toBe(false);
  });
});
