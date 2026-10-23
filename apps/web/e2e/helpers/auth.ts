import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { createDb, schema } from "@wytboard/db";
import { APP_URL, DATABASE_URL, MAILPIT_URL } from "../../playwright.config";

interface MailpitSummary {
  ID: string;
  Created: string;
}

/**
 * Frist für das Warten auf eine Mail. Großzügig, weil unter Last (viele Worker, kalter Server)
 * zwischen Klick und Eingang in Mailpit mehrere Sekunden liegen können; eine Mail, die da ist,
 * wird trotzdem sofort genommen.
 */
const MAIL_TIMEOUT_MS = 30_000;
const MAIL_POLL_MS = 250;

/**
 * Wartet auf die neueste Mail an `to` seit `since`, die `accept` erfüllt, und gibt sie mit
 * Klartext zurück. Prüft alle frischen Mails, nicht nur die neueste: Eine ältere Mail an dieselbe
 * Adresse im Zeitfenster (z. B. die Bestätigung kurz davor) darf die gesuchte nicht verdecken,
 * solange diese noch unterwegs ist.
 */
async function waitForMail(
  to: string,
  since: Date,
  accept: (mail: { Subject: string; Text: string }) => boolean,
  what: string,
): Promise<{ ID: string; Subject: string; Text: string }> {
  const deadline = Date.now() + MAIL_TIMEOUT_MS;
  const texts = new Map<string, string>();
  for (;;) {
    for (const mail of await mailsTo(to, since)) {
      let text = texts.get(mail.ID);
      if (text === undefined) {
        text = await mailText(mail.ID);
        texts.set(mail.ID, text);
      }
      if (accept({ Subject: mail.Subject, Text: text })) return { ...mail, Text: text };
    }
    if (Date.now() >= deadline) {
      throw new Error(`Keine Mail an ${to} ${what} binnen ${MAIL_TIMEOUT_MS / 1000} s`);
    }
    await new Promise((r) => setTimeout(r, MAIL_POLL_MS));
  }
}

/** Wartet auf die neueste Mail an `to` seit `since` und gibt den ersten passenden Link zurück. */
export async function linkFromMail(to: string, pattern: RegExp, since: Date): Promise<string> {
  const mail = await waitForMail(to, since, (m) => pattern.test(m.Text), `mit ${pattern}`);
  return mail.Text.match(pattern)![0];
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
export const REGISTER_LINK = new RegExp(`${escaped}/registrieren(\\?\\S*)?#email=\\S+`);
/** Betreff der Mail, die ein Anmeldelink für eine Adresse ohne Konto auslöst */
export const NO_ACCOUNT_SUBJECT = "Für diese Adresse gibt es noch kein wytboard-Konto";

/** Passwort, das der Anmelde-Helfer neuen Konten gibt. */
export const TEST_PASSWORD = "e2e-Passwort-lang-genug";

export function uniqueEmail(label: string): string {
  return `${label}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}@example.test`;
}

/**
 * Konto ohne Passwort direkt in der Datenbank – so wie ältere Anmeldelink-Konten oder Konten über
 * Google. Seit dem 19.10. legt der Anmeldelink selbst keine Konten mehr an (ADR-005, Nachtrag).
 */
export async function createPasswordlessAccount(email: string): Promise<void> {
  const db = createDb(DATABASE_URL, { max: 1 });
  try {
    await db
      .insert(schema.user)
      .values({
        id: randomUUID(),
        name: email.split("@")[0]!,
        email: email.toLowerCase(),
        emailVerified: true,
      })
      .onConflictDoNothing();
  } finally {
    await db.$client.end();
  }
}

/**
 * Meldet über den echten Anmeldelink-Weg an (Mail kommt in Mailpit an). Gibt es zur Adresse noch
 * kein Konto, kommt stattdessen der Hinweis „noch kein Konto“: Der Helfer registriert dann über
 * dessen Link (Name = Teil vor dem @, Passwort `TEST_PASSWORD`) und bestätigt – wie eine echte
 * neue Person. `setPassword: false` legt vorher ein Konto ohne Passwort an und bleibt auf der
 * Pflichtseite „Passwort festlegen“.
 */
export async function signIn(
  page: Page,
  email: string,
  next?: string,
  options: { setPassword?: boolean; password?: string } = {},
) {
  if (options.setPassword === false) await createPasswordlessAccount(email);
  const since = new Date(Date.now() - 1000);
  await page.goto(`${APP_URL}/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByRole("button", { name: "Ohne Passwort per Link anmelden" }).click();
  await expect(page.getByRole("heading", { name: "Schau in dein Postfach" })).toBeVisible();
  // Nur die Antwort auf diesen Klick zählt: Anmeldelink oder Hinweis „noch kein Konto“
  const mail = await waitForMail(
    email,
    since,
    (m) => m.Subject === NO_ACCOUNT_SUBJECT || MAGIC_LINK.test(m.Text),
    "mit Anmeldelink oder Hinweis „noch kein Konto“",
  );
  if (mail.Subject === NO_ACCOUNT_SUBJECT) {
    const registerLink = mail.Text.match(REGISTER_LINK)?.[0];
    if (!registerLink) throw new Error(`Kein Registrierungslink in der Mail an ${email}`);
    const registeredAt = new Date(Date.now() - 1000);
    await page.goto(registerLink);
    await expect(page.getByLabel("E-Mail-Adresse")).toHaveValue(email);
    await submitRegistration(page, email, {
      name: email.split("@")[0]!,
      password: options.password ?? TEST_PASSWORD,
    });
    await confirmRegistration(
      page,
      await linkFromMail(email, CONFIRM_LINK, registeredAt),
      options.password ?? TEST_PASSWORD,
    );
    await page.waitForURL((url) => !url.pathname.startsWith("/registrieren"));
    return;
  }
  const link = mail.Text.match(MAGIC_LINK)?.[0];
  if (!link) throw new Error(`Kein Anmeldelink in der Mail an ${email}`);
  await page.goto(link);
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
