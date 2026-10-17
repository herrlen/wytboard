import { TECH_LIMITS } from "@wytboard/shared";
import { addressKey } from "./rate-limit";

/**
 * Fehlgeschlagene Passwort-Anmeldung: Gehört die Adresse zu einem Konto **ohne** Passwort,
 * bekommt es einen Anmeldelink, über den es eins festlegt. Unbekannte Adressen und Konten mit
 * Passwort bekommen nichts. Die Antwort an den Browser ist in allen Fällen dieselbe (401, gleiche
 * Meldung) – diese Entscheidung läuft erst nach der Antwort, damit auch die Laufzeit nichts verrät.
 */
export type FailedLoginOutcome = "linkSent" | "unknown" | "hasPassword" | "rateLimited";

/** Konto zur Adresse, wie Better Auth es beim Anmelden sieht. */
export interface LoginAccount {
  userId: string;
  /** Passwort-Konto („credential“) mit gesetztem Hash */
  hasPassword: boolean;
}

export interface NoPasswordLinkDeps {
  findAccount(email: string): Promise<LoginAccount | null>;
  allow(key: string, max: number, windowMs: number): boolean;
  sendLink(email: string): Promise<void>;
}

/** Better-Auth-Konten → hat die Person ein Passwort? Gleiche Regel wie `/sign-in/email`. */
export function hasCredentialPassword(
  userId: string,
  accounts: ReadonlyArray<{ providerId: string; accountId: string; password?: string | null }>,
): boolean {
  return accounts.some(
    (a) => a.providerId === "credential" && a.accountId === userId && Boolean(a.password),
  );
}

export async function handleFailedPasswordLogin(
  rawEmail: unknown,
  deps: NoPasswordLinkDeps,
): Promise<FailedLoginOutcome> {
  const email = String(rawEmail ?? "")
    .trim()
    .toLowerCase();
  if (!email) return "unknown";
  const account = await deps.findAccount(email);
  if (!account) return "unknown";
  if (account.hasPassword) return "hasPassword";
  // Erst hier zählen: nur echte Versandfälle verbrauchen das Kontingent der Adresse.
  if (
    !deps.allow(
      addressKey("no-password-link", email),
      TECH_LIMITS.noPasswordLinkMailsPerEmail,
      TECH_LIMITS.noPasswordLinkMailWindowMs,
    )
  ) {
    return "rateLimited";
  }
  await deps.sendLink(email);
  return "linkSent";
}
