import { TECH_LIMITS } from "@wytboard/shared";
import type { Translate } from "@/i18n";

/** Fehlerschlüssel der Passwort-Formulare (Zod-Meldungen und Server-Antworten). */
export type PasswordError =
  | "tooShort"
  | "tooLong"
  | "required"
  | "mismatch"
  | "same"
  | "wrongCurrent"
  | "rateLimit"
  | "generic";

const KNOWN = new Set<string>([
  "tooShort",
  "tooLong",
  "required",
  "mismatch",
  "same",
  "wrongCurrent",
  "rateLimit",
  "generic",
]);

export function asPasswordError(value: string | undefined): PasswordError {
  return value && KNOWN.has(value) ? (value as PasswordError) : "generic";
}

/** Text zu einem Fehlerschlüssel, in der Sprache des Übersetzers. */
export function passwordErrorText(t: Translate, error: PasswordError): string {
  const vars = { min: TECH_LIMITS.passwordMinLength, max: TECH_LIMITS.passwordMaxLength };
  return t(`password.errors.${error}`, vars);
}
