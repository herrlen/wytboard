import { TECH_LIMITS } from "@wytboard/shared";
import { addressKey } from "./rate-limit";
import { safeNext } from "./safe-next";

/**
 * Registrierung mit Bestätigungslink (ADR-005). Reine Abläufe mit austauschbaren Abhängigkeiten –
 * die Better-Auth-Endpunkte stehen in `registration-plugin.ts`.
 *
 * Ablauf: Formular → (nach der Antwort) Konto vorhanden? → Mail „Du hast schon ein Konto“, sonst
 * offene Registrierung speichern und Bestätigungslink schicken. Die Antwort an den Browser ist in
 * allen Fällen dieselbe. Das Konto entsteht erst auf der Bestätigungsseite – und nur mit dem
 * Passwort, das bei der Registrierung gewählt wurde (verhindert das Vorab-Anlegen fremder Konten).
 */

export type RegistrationOutcome = "pending" | "existing" | "existingRateLimited";

export interface RegistrationInput {
  name: string;
  email: string;
  password: string;
  next: string;
}

export interface RegistrationDeps {
  accountExists(email: string): Promise<boolean>;
  hashPassword(password: string): Promise<string>;
  newToken(): string;
  hashToken(token: string): string;
  savePending(row: {
    email: string;
    name: string;
    passwordHash: string;
    tokenHash: string;
  }): Promise<void>;
  deleteExpired(): Promise<unknown>;
  allow(key: string, max: number, windowMs: number): boolean;
  sendConfirmMail(email: string, url: string): Promise<void>;
  sendExistingMail(email: string): Promise<void>;
}

/** Link aus der Bestätigungsmail. Token im Fragment: Es erreicht nie einen Server-Log. */
export function confirmRegistrationUrl(appUrl: string, token: string, next: string): string {
  const target = safeNext(next);
  const query = target === "/" ? "" : `?next=${encodeURIComponent(target)}`;
  return `${appUrl}/registrieren/bestaetigen${query}#token=${encodeURIComponent(token)}`;
}

/** Registrierung verarbeiten – läuft nach der Antwort an den Browser. */
export async function handleRegistration(
  input: RegistrationInput,
  appUrl: string,
  deps: RegistrationDeps,
): Promise<RegistrationOutcome> {
  const email = input.email.trim().toLowerCase();
  // Abgelaufene Zeilen räumt jede neue Registrierung mit weg (es gibt keinen Wartungsjob).
  await deps.deleteExpired();

  if (await deps.accountExists(email)) {
    // Wer eine fremde Adresse wiederholt registriert, löst höchstens eine solche Mail aus.
    if (
      !deps.allow(
        addressKey("register-existing", email),
        TECH_LIMITS.registrationExistingMailsPerEmail,
        TECH_LIMITS.authAttemptWindowMs,
      )
    ) {
      return "existingRateLimited";
    }
    await deps.sendExistingMail(email);
    return "existing";
  }

  const token = deps.newToken();
  await deps.savePending({
    email,
    name: input.name.trim(),
    passwordHash: await deps.hashPassword(input.password),
    tokenHash: deps.hashToken(token),
  });
  await deps.sendConfirmMail(email, confirmRegistrationUrl(appUrl, token, input.next));
  return "pending";
}

/** Fehlercodes der Bestätigung (Antwort `code`, die Oberfläche übersetzt sie). */
export type ConfirmError = "INVALID_LINK" | "WRONG_PASSWORD" | "ACCOUNT_EXISTS";

export interface PendingRow {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
}

export type ConfirmResult = { ok: true; row: PendingRow } | { ok: false; error: ConfirmError };

export interface ConfirmDeps {
  findPending(tokenHash: string): Promise<PendingRow | null>;
  hashToken(token: string): string;
  hashPassword(password: string): Promise<string>;
  verifyPassword(hash: string, password: string): Promise<boolean>;
  recordFailure(id: string): Promise<number>;
  consume(id: string): Promise<boolean>;
  accountExists(email: string): Promise<boolean>;
}

/**
 * Bestätigungsseite: Token gültig (nicht abgelaufen, nicht gesperrt) und Passwort passt → die Zeile
 * wird verbraucht, der Aufrufer legt das Konto an. Falsches Passwort zählt; ab dem Limit gilt der
 * Link als ungültig. Unbekanntes Token kostet dieselbe Hash-Arbeit wie ein bekanntes.
 */
export async function checkRegistrationConfirmation(
  token: string,
  password: string,
  deps: ConfirmDeps,
): Promise<ConfirmResult> {
  const row = await deps.findPending(deps.hashToken(token));
  if (!row) {
    await deps.hashPassword(password);
    return { ok: false, error: "INVALID_LINK" };
  }
  if (!(await deps.verifyPassword(row.passwordHash, password))) {
    const failures = await deps.recordFailure(row.id);
    return {
      ok: false,
      error:
        failures >= TECH_LIMITS.registrationConfirmAttempts ? "INVALID_LINK" : "WRONG_PASSWORD",
    };
  }
  if (!(await deps.consume(row.id))) return { ok: false, error: "INVALID_LINK" };
  // Inzwischen anders angelegt (Anmeldelink, Google, Einladung): kein zweites Konto, kein Passwort
  // an ein fremdes Konto hängen.
  if (await deps.accountExists(row.email)) return { ok: false, error: "ACCOUNT_EXISTS" };
  return { ok: true, row };
}
