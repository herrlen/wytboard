import { and, eq, gt, lt, lte, sql } from "drizzle-orm";
import { TECH_LIMITS } from "@wytboard/shared";
import type { Database } from "../client.js";
import { pendingRegistration } from "../schema/index.js";

export type PendingRegistrationRow = typeof pendingRegistration.$inferSelect;

export interface NewPendingRegistration {
  email: string;
  name: string;
  passwordHash: string;
  tokenHash: string;
}

/** Abgelaufene Registrierungen löschen (bei jeder neuen Registrierung mit aufgerufen). */
export async function deleteExpiredPendingRegistrations(
  db: Database,
  now = new Date(),
): Promise<number> {
  const rows = await db
    .delete(pendingRegistration)
    .where(lte(pendingRegistration.expiresAt, now))
    .returning({ id: pendingRegistration.id });
  return rows.length;
}

/**
 * Registrierung merken. Gibt es zur Adresse schon eine offene, ersetzt die neue sie vollständig –
 * neues Token, neues Passwort, Zähler auf null. Der alte Link gilt damit nicht mehr.
 */
export async function savePendingRegistration(
  db: Database,
  input: NewPendingRegistration,
  now = new Date(),
): Promise<void> {
  const email = input.email.trim().toLowerCase();
  const expiresAt = new Date(now.getTime() + TECH_LIMITS.registrationTtlHours * 60 * 60 * 1000);
  const values = {
    name: input.name,
    passwordHash: input.passwordHash,
    tokenHash: input.tokenHash,
    failedAttempts: 0,
    expiresAt,
    createdAt: now,
  };
  await db
    .insert(pendingRegistration)
    .values({ email, ...values })
    .onConflictDoUpdate({ target: pendingRegistration.email, set: values });
}

/**
 * Offene Registrierung zum Token: nicht abgelaufen und nicht gesperrt (zu viele falsche
 * Passwörter). Sonst null – Aufrufer zeigen in allen Fällen dieselbe Meldung.
 */
export async function findPendingRegistration(
  db: Database,
  tokenHash: string,
  now = new Date(),
): Promise<PendingRegistrationRow | null> {
  const [row] = await db
    .select()
    .from(pendingRegistration)
    .where(
      and(
        eq(pendingRegistration.tokenHash, tokenHash),
        gt(pendingRegistration.expiresAt, now),
        lt(pendingRegistration.failedAttempts, TECH_LIMITS.registrationConfirmAttempts),
      ),
    )
    .limit(1);
  return row ?? null;
}

/** Falsches Passwort zählen (atomar). Gibt die neue Zahl der Fehlversuche zurück. */
export async function recordFailedRegistrationAttempt(db: Database, id: string): Promise<number> {
  const [row] = await db
    .update(pendingRegistration)
    .set({ failedAttempts: sql`${pendingRegistration.failedAttempts} + 1` })
    .where(eq(pendingRegistration.id, id))
    .returning({ failedAttempts: pendingRegistration.failedAttempts });
  return row?.failedAttempts ?? TECH_LIMITS.registrationConfirmAttempts;
}

/**
 * Registrierung einlösen: löscht die Zeile, aber nur, wenn sie noch gültig ist. Von zwei
 * gleichzeitigen Versuchen gewinnt genau einer (`true`); der Link ist danach verbraucht.
 */
export async function consumePendingRegistration(
  db: Database,
  id: string,
  now = new Date(),
): Promise<boolean> {
  const rows = await db
    .delete(pendingRegistration)
    .where(
      and(
        eq(pendingRegistration.id, id),
        gt(pendingRegistration.expiresAt, now),
        lt(pendingRegistration.failedAttempts, TECH_LIMITS.registrationConfirmAttempts),
      ),
    )
    .returning({ id: pendingRegistration.id });
  return rows.length > 0;
}
