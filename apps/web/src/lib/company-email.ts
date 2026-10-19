import { isCompanyEmail } from "@wytboard/shared";
import { env } from "./env";

/*
 * Nur Firmen-Adressen (ADR-007): Neue Konten und Einladungen gibt es nur für Adressen, deren Domain
 * kein Freemail- oder Wegwerf-Anbieter ist. Ausnahmen kommen aus der Env, nie aus dem Code:
 * Betreiber (SUPERADMIN_EMAILS) und Test-Konten (TESTER_EMAILS, ohne Betreiber-Rechte).
 * Bestehende Konten mit Freemail-Adresse bleiben nutzbar – geprüft wird nur beim Anlegen.
 */

/** Fehlercode für Oberfläche und Google-Weiterleitung (`/login?error=…`). */
export const COMPANY_EMAIL_REQUIRED = "COMPANY_EMAIL_REQUIRED";

export interface ExemptLists {
  superadmins: readonly string[];
  testers: readonly string[];
}

const envLists = (): ExemptLists => ({
  superadmins: env.SUPERADMIN_EMAILS,
  testers: env.TESTER_EMAILS,
});

/** Adresse steht auf einer der Ausnahme-Listen (ohne Groß-/Kleinschreibung und Leerzeichen). */
export function isExemptEmail(email: string, lists: ExemptLists = envLists()): boolean {
  const normalized = email.trim().toLowerCase();
  return lists.superadmins.includes(normalized) || lists.testers.includes(normalized);
}

/** Darf zu dieser Adresse ein Konto entstehen bzw. eine Einladung verschickt werden? */
export function allowsNewAccount(email: string, lists: ExemptLists = envLists()): boolean {
  return isCompanyEmail(email) || isExemptEmail(email, lists);
}
