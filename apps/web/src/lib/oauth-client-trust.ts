import { TECH_LIMITS } from "@wytboard/shared";

/*
 * Die dynamische Client-Registrierung ist offen (MCP braucht sie) – der Name einer App ist also,
 * was die registrierende Stelle eingetragen hat, auch „Claude“. Nicht fälschen lässt sich, wohin
 * der Autorisierungscode geht: die Weiterleitungsadresse. Die Zustimmungsseite zeigt ihren Host
 * und warnt bei Hosts, die wir nicht kennen (ADR-008, wie inhouseticket).
 */

/** Weiterleitungs-Hosts der Connectoren von Anthropic (claude.ai, claude.com). Nur https, exakt. */
export const KNOWN_REDIRECT_HOSTS: readonly string[] = ["claude.ai", "claude.com"];

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export interface RedirectTrust {
  /** Was die Person sieht: Host (bei Loopback mit Port) bzw. Schema bei App-Links */
  host: string;
  /** known: Anthropic · loopback: ein Programm auf diesem Gerät · unknown: alles andere */
  kind: "known" | "loopback" | "unknown";
}

/** Ordnet eine Weiterleitungsadresse ein; null, wenn sie keine gültige absolute URL ist. */
export function redirectTrust(uri: string | null | undefined): RedirectTrust | null {
  if (!uri) return null;
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    return null;
  }
  if (url.protocol === "https:" || url.protocol === "http:") {
    if (!url.hostname) return null;
    if (LOOPBACK_HOSTS.has(url.hostname)) return { host: url.host, kind: "loopback" };
    if (url.protocol === "https:" && !url.port && KNOWN_REDIRECT_HOSTS.includes(url.hostname)) {
      return { host: url.hostname, kind: "known" };
    }
    return { host: url.host, kind: "unknown" };
  }
  // App-Links (cursor://, vscode:// …): Jede App kann ein Schema beanspruchen – nie „bekannt“
  return { host: url.host ? `${url.protocol}//${url.host}` : url.protocol, kind: "unknown" };
}

/**
 * Weiterleitungsadresse einer Anfrage, nur wenn die App sie registriert hat (prüft der Provider
 * ebenso; so bleibt die Seite ehrlich, falls sich das je ändert). Ohne Angabe die einzige
 * registrierte Adresse.
 */
export function consentRedirectUri(
  requested: string | null,
  registered: readonly string[],
): string | null {
  if (requested) return registered.includes(requested) ? requested : null;
  return registered.length === 1 ? (registered[0] ?? null) : null;
}

/** Name zum Speichern und Anzeigen: ohne Steuer- und Richtungszeichen, gekürzt. */
export function sanitizeClientName(name: unknown): string | undefined {
  if (typeof name !== "string") return undefined;
  const clean = name
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return undefined;
  const chars = Array.from(clean);
  const max = TECH_LIMITS.oauthClientNameMaxLength;
  return chars.length > max
    ? `${chars
        .slice(0, max - 1)
        .join("")
        .trimEnd()}…`
    : clean;
}
