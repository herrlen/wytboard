import { expect, type Page } from "@playwright/test";
import { APP_URL, MAILPIT_URL } from "../../playwright.config";

interface MailpitSummary {
  ID: string;
  Created: string;
}

/** Wartet auf die neueste Mail an `to` seit `since` und gibt den ersten passenden Link zurück. */
export async function linkFromMail(to: string, pattern: RegExp, since: Date): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt++) {
    const res = await fetch(
      `${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`,
    );
    const { messages } = (await res.json()) as { messages: MailpitSummary[] };
    const fresh = messages.find((m) => new Date(m.Created) >= since);
    if (fresh) {
      const msg = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${fresh.ID}`)).json()) as {
        Text: string;
      };
      const link = msg.Text.match(pattern)?.[0];
      if (link) return link;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Keine Mail an ${to} mit ${pattern}`);
}

/** Alle Mails an `to` seit `since` (neueste zuerst), mit Betreff. */
export async function mailsTo(to: string, since: Date): Promise<{ ID: string; Subject: string }[]> {
  const res = await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
  const { messages } = (await res.json()) as {
    messages: (MailpitSummary & { Subject: string })[];
  };
  return messages.filter((m) => new Date(m.Created) >= since);
}

/** Klartext einer Mail aus Mailpit. */
export async function mailText(id: string): Promise<string> {
  const msg = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${id}`)).json()) as {
    Text: string;
  };
  return msg.Text;
}

const escaped = APP_URL.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const MAGIC_LINK = new RegExp(`${escaped}/api/auth/magic-link/verify\\?\\S+`);
export const INVITE_LINK = new RegExp(`${escaped}/invite/\\S+`);
export const RESET_LINK = new RegExp(`${escaped}/passwort-neu#token=\\S+`);
export const CONFIRM_LINK = new RegExp(`${escaped}/registrieren/bestaetigen\\S*#token=\\S+`);

/** Passwort, das der Anmelde-Helfer neuen Konten gibt. */
export const TEST_PASSWORD = "e2e-Passwort-lang-genug";

export function uniqueEmail(label: string): string {
  return `${label}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}@example.test`;
}

/**
 * Meldet über den echten Magic-Link-Weg an (Mail kommt in Mailpit an). Neue Konten müssen danach
 * ein Passwort festlegen – das erledigt der Helfer, außer `setPassword: false`.
 */
export async function signIn(
  page: Page,
  email: string,
  next?: string,
  options: { setPassword?: boolean; password?: string } = {},
) {
  const since = new Date(Date.now() - 1000);
  await page.goto(`${APP_URL}/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByRole("button", { name: "Ohne Passwort per Link anmelden" }).click();
  await expect(page.getByRole("heading", { name: "Schau in dein Postfach" })).toBeVisible();
  await page.goto(await linkFromMail(email, MAGIC_LINK, since));
  if (options.setPassword !== false && new URL(page.url()).pathname === "/passwort-festlegen") {
    await setInitialPassword(page, options.password ?? TEST_PASSWORD);
  }
}

/** Füllt die Pflichtseite „Passwort festlegen“ aus und wartet auf die Weiterleitung. */
export async function setInitialPassword(page: Page, password = TEST_PASSWORD) {
  await expect(page.getByRole("heading", { name: "Passwort festlegen" })).toBeVisible();
  await page.getByLabel("Neues Passwort", { exact: true }).fill(password);
  await page.getByLabel("Passwort wiederholen", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Passwort speichern und weiter" }).click();
  await page.waitForURL((url) => url.pathname !== "/passwort-festlegen");
}

/** Anmeldung mit E-Mail und Passwort (Hauptweg der Login-Seite). */
export async function signInWithPassword(page: Page, email: string, password = TEST_PASSWORD) {
  await page.goto(`${APP_URL}/login`);
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByLabel("Passwort", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
}

/**
 * Registriert über die Seite „Registrieren“ (Name, E-Mail, Passwort) und wartet auf die neutrale
 * Antwort. Gibt den Zeitpunkt zurück, ab dem die Mail in Mailpit gesucht wird.
 */
export async function register(
  page: Page,
  email: string,
  options: { name?: string; password?: string; next?: string } = {},
): Promise<Date> {
  const since = new Date(Date.now() - 1000);
  await page.goto(
    `${APP_URL}/registrieren${options.next ? `?next=${encodeURIComponent(options.next)}` : ""}`,
  );
  await submitRegistration(page, email, options);
  return since;
}

/** Füllt das Formular „Registrieren“ auf der aktuellen Seite aus und schickt es ab. */
export async function submitRegistration(
  page: Page,
  email: string,
  options: { name?: string; password?: string } = {},
) {
  await page.getByLabel("Name", { exact: true }).fill(options.name ?? "Erika Muster");
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByLabel("Passwort", { exact: true }).fill(options.password ?? TEST_PASSWORD);
  await page.getByRole("button", { name: "Registrieren", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Schau in dein Postfach" })).toBeVisible();
}

/** Bestätigungsseite: Passwort der Registrierung eingeben und absenden. */
export async function confirmRegistration(page: Page, link: string, password = TEST_PASSWORD) {
  // Gleiche Seite mit anderem Fragment lädt nicht neu – erst weg, dann zum Link
  await page.goto("about:blank");
  await page.goto(link);
  await expect(page.getByRole("heading", { name: "Registrierung bestätigen" })).toBeVisible();
  await page.getByLabel("Passwort", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Konto anlegen" }).click();
}
