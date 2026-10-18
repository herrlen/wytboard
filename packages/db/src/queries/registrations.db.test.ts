import { afterAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { TECH_LIMITS } from "@wytboard/shared";
import { createDb } from "../client.js";
import { pendingRegistration } from "../schema/index.js";
import {
  consumePendingRegistration,
  deleteExpiredPendingRegistrations,
  findPendingRegistration,
  recordFailedRegistrationAttempt,
  savePendingRegistration,
} from "./index.js";

const db = createDb(
  process.env.DATABASE_URL ?? "postgres://wytboard:wytboard@localhost:5452/wytboard",
  { max: 2 },
);
const run = Date.now().toString(36);
const emails: string[] = [];
const HOUR = 60 * 60 * 1000;

function address(label: string) {
  const email = `reg-${label}-${run}@example.test`;
  emails.push(email);
  return email;
}

async function save(email: string, token: string, now = new Date()) {
  await savePendingRegistration(
    db,
    { email, name: "Ada", passwordHash: `salt:${token}`, tokenHash: `hash-${token}-${run}` },
    now,
  );
  return `hash-${token}-${run}`;
}

afterAll(async () => {
  await db.delete(pendingRegistration).where(inArray(pendingRegistration.email, emails));
  await db.$client.end();
});

describe("pending_registration", () => {
  it("speichert die Adresse klein geschrieben, gültig 24 Stunden", async () => {
    const email = address("klein");
    const now = new Date();
    const tokenHash = await save(email.toUpperCase(), "a", now);
    const row = await findPendingRegistration(db, tokenHash, now);
    expect(row?.email).toBe(email);
    expect(row?.failedAttempts).toBe(0);
    expect(row!.expiresAt.getTime() - now.getTime()).toBe(TECH_LIMITS.registrationTtlHours * HOUR);
  });

  it("Datenbank lehnt Großbuchstaben in der Adresse ab", async () => {
    await expect(
      db.insert(pendingRegistration).values({
        email: `Gross-${run}@example.test`,
        name: "x",
        passwordHash: "x",
        tokenHash: `gross-${run}`,
        expiresAt: new Date(Date.now() + HOUR),
      }),
    ).rejects.toThrow();
  });

  it("neuere Registrierung ersetzt die ältere – der alte Link gilt nicht mehr", async () => {
    const email = address("ersetzt");
    const first = await save(email, "alt");
    await recordFailedRegistrationAttempt(db, (await findPendingRegistration(db, first))!.id);
    const second = await save(email, "neu");
    expect(await findPendingRegistration(db, first)).toBeNull();
    const row = await findPendingRegistration(db, second);
    expect(row?.passwordHash).toBe("salt:neu");
    expect(row?.failedAttempts).toBe(0);
    const all = await db
      .select()
      .from(pendingRegistration)
      .where(eq(pendingRegistration.email, email));
    expect(all).toHaveLength(1);
  });

  it("abgelaufen: nicht mehr zu finden, nicht einlösbar, wird aufgeräumt", async () => {
    const email = address("abgelaufen");
    const past = new Date(Date.now() - (TECH_LIMITS.registrationTtlHours + 1) * HOUR);
    const tokenHash = await save(email, "alt", past);
    expect(await findPendingRegistration(db, tokenHash)).toBeNull();
    const [row] = await db
      .select()
      .from(pendingRegistration)
      .where(eq(pendingRegistration.email, email));
    expect(await consumePendingRegistration(db, row!.id)).toBe(false);
    expect(await deleteExpiredPendingRegistrations(db)).toBeGreaterThanOrEqual(1);
    const left = await db
      .select()
      .from(pendingRegistration)
      .where(eq(pendingRegistration.email, email));
    expect(left).toHaveLength(0);
  });

  it("gesperrt nach zu vielen falschen Passwörtern", async () => {
    const email = address("gesperrt");
    const tokenHash = await save(email, "x");
    const { id } = (await findPendingRegistration(db, tokenHash))!;
    for (let i = 1; i < TECH_LIMITS.registrationConfirmAttempts; i++) {
      expect(await recordFailedRegistrationAttempt(db, id)).toBe(i);
      expect(await findPendingRegistration(db, tokenHash)).not.toBeNull();
    }
    expect(await recordFailedRegistrationAttempt(db, id)).toBe(
      TECH_LIMITS.registrationConfirmAttempts,
    );
    expect(await findPendingRegistration(db, tokenHash)).toBeNull();
    expect(await consumePendingRegistration(db, id)).toBe(false);
  });

  it("einlösen nur einmal – auch bei zwei gleichzeitigen Versuchen", async () => {
    const email = address("einmal");
    const tokenHash = await save(email, "y");
    const { id } = (await findPendingRegistration(db, tokenHash))!;
    const results = await Promise.all([
      consumePendingRegistration(db, id),
      consumePendingRegistration(db, id),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await findPendingRegistration(db, tokenHash)).toBeNull();
  });
});
