import { TECH_LIMITS } from "@wytboard/shared";
import { addressKey } from "./rate-limit";
import { safeNext } from "./safe-next";

/**
 * Anmeldelink angefordert (ADR-005, Nachtrag 19.10.): Der Anmeldelink meldet nur an, er legt kein
 * Konto an. Gibt es zur Adresse ein Konto, geht der Link raus; sonst ein Hinweis mit Link zur
 * Registrierung, höchstens einer je Adresse im Zeitfenster. Die Antwort an den Browser ist in
 * allen Fällen dieselbe („Schau in dein Postfach“) – diese Entscheidung läuft erst nach der Antwort.
 */
export type MagicLinkOutcome = "linkSent" | "noAccountMail" | "noAccountRateLimited";

export interface MagicLinkDeps {
  accountExists(email: string): Promise<boolean>;
  allow(key: string, max: number, windowMs: number): boolean;
  sendLink(): Promise<void>;
  sendNoAccountMail(email: string, registerUrl: string): Promise<void>;
}

/**
 * Link „registriere dich hier“: Adresse im Fragment vorausgefüllt – sie erreicht so nie einen
 * Server-Log, und die Reichweitenmessung lässt Fragmente weg. Das Rücksprungziel (z. B. eine
 * Einladung) bleibt erhalten.
 */
export function registerUrl(appUrl: string, email: string, next: string): string {
  const target = safeNext(next);
  const query = target === "/" ? "" : `?next=${encodeURIComponent(target)}`;
  return `${appUrl}/registrieren${query}#email=${encodeURIComponent(email)}`;
}

export async function handleMagicLinkRequest(
  rawEmail: string,
  next: string,
  appUrl: string,
  deps: MagicLinkDeps,
): Promise<MagicLinkOutcome> {
  const email = rawEmail.trim().toLowerCase();
  if (await deps.accountExists(email)) {
    await deps.sendLink();
    return "linkSent";
  }
  if (
    !deps.allow(
      addressKey("magic-no-account", email),
      TECH_LIMITS.noAccountMailsPerEmail,
      TECH_LIMITS.authAttemptWindowMs,
    )
  ) {
    return "noAccountRateLimited";
  }
  await deps.sendNoAccountMail(email, registerUrl(appUrl, email, next));
  return "noAccountMail";
}
