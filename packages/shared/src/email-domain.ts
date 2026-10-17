/**
 * Firmen-Domains für „Kollegen dürfen beitreten“ (Workspace-Domain).
 *
 * Freemail- und Wegwerf-Anbieter lassen sich nicht beanspruchen – sonst könnte jede Person mit
 * einer Gmail-Adresse einem fremden Workspace beitreten. Die Liste ist erweiterbar; geprüft werden
 * auch Subdomains („mail.gmx.de“ → „gmx.de“).
 */
export const FREEMAIL_DOMAINS: ReadonlySet<string> = new Set([
  // International
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "outlook.de",
  "hotmail.com",
  "hotmail.de",
  "live.com",
  "live.de",
  "msn.com",
  "yahoo.com",
  "yahoo.de",
  "ymail.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "aol.com",
  "aol.de",
  "proton.me",
  "protonmail.com",
  "protonmail.ch",
  "pm.me",
  "tutanota.com",
  "tutanota.de",
  "tuta.io",
  "tuta.com",
  "zoho.com",
  "yandex.com",
  "yandex.ru",
  "mail.ru",
  "gmx.com",
  "gmx.net",
  "mail.com",
  "fastmail.com",
  "hey.com",
  // Deutschland / DACH
  "gmx.de",
  "gmx.at",
  "gmx.ch",
  "web.de",
  "t-online.de",
  "freenet.de",
  "mail.de",
  "posteo.de",
  "posteo.net",
  "mailbox.org",
  "arcor.de",
  "online.de",
  "email.de",
  "vodafone.de",
  "bluewin.ch",
  "a1.net",
  // Wegwerf-Adressen
  "mailinator.com",
  "guerrillamail.com",
  "10minutemail.com",
  "temp-mail.org",
  "trashmail.com",
  "yopmail.com",
  "wegwerfmail.de",
]);

/** Maximale Länge einer Domain (RFC 1035) */
const DOMAIN_MAX_LENGTH = 253;
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** Domain einer E-Mail-Adresse, klein geschrieben, ohne Punkt am Ende – oder null. */
export function emailDomain(email: string): string | null {
  const at = email.trim().lastIndexOf("@");
  if (at <= 0) return null;
  const domain = email
    .trim()
    .slice(at + 1)
    .toLowerCase()
    .replace(/\.$/, "");
  if (!domain || domain.length > DOMAIN_MAX_LENGTH) return null;
  const labels = domain.split(".");
  if (labels.length < 2 || !labels.every((l) => LABEL.test(l))) return null;
  return domain;
}

/** true für Freemail- und Wegwerf-Anbieter, auch für deren Subdomains. */
export function isFreemailDomain(domain: string): boolean {
  const labels = domain.toLowerCase().split(".");
  for (let i = 0; i < labels.length - 1; i++) {
    if (FREEMAIL_DOMAINS.has(labels.slice(i).join("."))) return true;
  }
  return false;
}

/**
 * Domain, die ein Workspace für diese Adresse beanspruchen bzw. über die die Person beitreten
 * kann – null bei Freemail oder ungültiger Adresse.
 */
export function companyDomain(email: string): string | null {
  const domain = emailDomain(email);
  if (!domain || isFreemailDomain(domain)) return null;
  return domain;
}
