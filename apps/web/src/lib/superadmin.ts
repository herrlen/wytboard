import { notFound } from "next/navigation";
import { env } from "./env";
import { getSession, requireUser } from "./session";

/*
 * Betreiber von wytboard (Len Messerschmidt e.K.), je Deployment per SUPERADMIN_EMAILS – nie im
 * Code (ADR-003). Sieht auf /admin Kennzahlen und Owner-Kontakt je Workspace, nie Board-Inhalte.
 */

export function isSuperadminEmail(
  email: string | null | undefined,
  list: readonly string[] = env.SUPERADMIN_EMAILS,
): boolean {
  if (!email) return false;
  return list.includes(email.trim().toLowerCase());
}

/**
 * Alle anderen bekommen 404, damit /admin sich nicht verrät – auch Abgemeldete: keine
 * Weiterleitung zum Login, die zeigen würde, dass es die Seite gibt. Der Betreiber meldet sich
 * vorher normal an. Nur mit bestätigter Adresse (zusätzliche Sicherung). Danach gilt wie überall
 * die Passwort-Pflicht. Server Actions prüfen erneut.
 */
export async function requireSuperadmin() {
  const session = await getSession();
  if (!session || !session.user.emailVerified || !isSuperadminEmail(session.user.email)) notFound();
  return requireUser("/admin");
}
