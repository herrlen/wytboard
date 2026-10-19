import { expect, test, type Page } from "@playwright/test";
import { APP_URL } from "../playwright.config";
import {
  INVITE_LINK,
  MAGIC_LINK,
  RESET_LINK,
  TEST_PASSWORD,
  linkFromMail,
  mailText,
  mailsTo,
  setInitialPassword,
  signIn,
  signInWithPassword,
  uniqueEmail,
} from "./helpers/auth";

/** Sichtbare Meldung (ohne den leeren Routen-Ansager von Next). */
const alertOf = (page: Page) => page.getByRole("alert").filter({ hasText: /\S/ });

/** Neuer Nutzer mit Passwort und Workspace; landet im Dashboard. */
async function newUserWithWorkspace(page: Page, email: string) {
  await signIn(page, email);
  await page.getByLabel("Name des Workspaces").fill(`PW ${Date.now().toString(36)}`);
  await page.getByRole("button", { name: "Workspace anlegen" }).click();
  await expect(page.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
}

test("Magic Link → Passwort festlegen (Pflicht, serverseitig) → App; danach Anmeldung mit Passwort", async ({
  page,
}) => {
  const email = uniqueEmail("pw-neu");
  await signIn(page, email, undefined, { setPassword: false });
  await expect(page).toHaveURL(`${APP_URL}/passwort-festlegen`);
  await expect(page.getByText(`Konto: ${email}`)).toBeVisible();

  // Ohne Passwort ist jede App-Seite zu – auch direkt aufgerufen, auch die API.
  await page.goto(`${APP_URL}/onboarding`);
  await expect(page).toHaveURL(`${APP_URL}/passwort-festlegen?next=%2Fonboarding`);
  const api = await page.evaluate(() =>
    fetch("/api/boards/00000000-0000-4000-8000-000000000000/document").then((r) => r.status),
  );
  expect(api).toBe(403);

  // Client- und Server-Validierung: zu kurz, nicht gleich
  await page.getByLabel("Neues Passwort", { exact: true }).fill("kurz");
  await page.getByLabel("Passwort wiederholen", { exact: true }).fill("kurz");
  await page.getByRole("button", { name: "Passwort speichern und weiter" }).click();
  await expect(alertOf(page)).toHaveText("Das Passwort braucht mindestens 10 Zeichen.");
  await page.getByLabel("Neues Passwort", { exact: true }).fill(TEST_PASSWORD);
  await page.getByLabel("Passwort wiederholen", { exact: true }).fill(`${TEST_PASSWORD}x`);
  await page.getByRole("button", { name: "Passwort speichern und weiter" }).click();
  await expect(alertOf(page)).toHaveText("Die beiden Passwörter stimmen nicht überein.");

  // Anzeigen/Verbergen per Tastatur
  const field = page.getByLabel("Neues Passwort", { exact: true });
  await expect(field).toHaveAttribute("type", "password");
  await expect(field).toHaveAttribute("autocomplete", "new-password");
  await page.getByRole("button", { name: "Neues Passwort anzeigen" }).focus();
  await page.keyboard.press("Enter");
  await expect(field).toHaveAttribute("type", "text");
  await expect(page.getByRole("button", { name: "Neues Passwort verbergen" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  // Festlegen → weiter zum ursprünglichen Ziel
  await page.getByLabel("Passwort wiederholen", { exact: true }).fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Passwort speichern und weiter" }).click();
  await expect(page).toHaveURL(`${APP_URL}/onboarding`);
  await page.getByLabel("Name des Workspaces").fill(`PW ${Date.now().toString(36)}`);
  await page.getByRole("button", { name: "Workspace anlegen" }).click();
  await expect(page.getByRole("heading", { name: "Alle Boards" })).toBeVisible();

  // Die Seite „Passwort festlegen“ ist danach nicht mehr erreichbar
  await page.goto(`${APP_URL}/passwort-festlegen`);
  await expect(page).not.toHaveURL(/passwort-festlegen/);

  // Abmelden, mit Passwort anmelden
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL(`${APP_URL}/login`);

  // Falsches Passwort und unbekannte Adresse: dieselbe Meldung (keine Nutzer-Aufzählung)
  const since = new Date(Date.now() - 1000);
  const unknown = uniqueEmail("gibt-es-nicht");
  await signInWithPassword(page, email, "falsches-passwort");
  const wrong = await alertOf(page).textContent();
  await signInWithPassword(page, unknown, "falsches-passwort");
  await expect(alertOf(page)).toHaveText(wrong!);
  expect(wrong).toContain("E-Mail-Adresse oder Passwort stimmt nicht");
  // Konto mit Passwort und unbekannte Adresse bekommen keine Mail
  await page.waitForTimeout(1500);
  expect(await mailsTo(email, since)).toHaveLength(0);
  expect(await mailsTo(unknown, since)).toHaveLength(0);

  await signInWithPassword(page, email);
  await expect(page.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
});

test("Konto ohne Passwort: Passwort-Anmeldung → sichtbare Meldung + Mail → Link → Passwort festlegen → App", async ({
  page,
}) => {
  // Konto ohne Passwort (wie bei Len: früher per Anmeldelink angelegt), Pflichtseite verlassen
  const email = uniqueEmail("pw-ohne");
  await signIn(page, email, undefined, { setPassword: false });
  await expect(page).toHaveURL(`${APP_URL}/passwort-festlegen`);
  await page.getByRole("button", { name: "Abmelden" }).click();
  await expect(page).toHaveURL(/\/login/);

  const since = new Date();
  await signInWithPassword(page, email, "irgendein-Passwort");
  const box = alertOf(page);
  await expect(box).toHaveText(
    "E-Mail-Adresse oder Passwort stimmt nicht. Falls dein Konto noch kein Passwort hat, haben wir dir gerade einen Link geschickt, mit dem du eins festlegst.",
  );
  await expect(box).toBeFocused();
  // Passwort nie in der Adresszeile, abgelehntes Passwort nicht mehr im Feld
  expect(page.url()).toBe(`${APP_URL}/login`);
  await expect(page.getByLabel("Passwort", { exact: true })).toHaveValue("");
  await expect(
    page.getByRole("button", { name: "Anmeldelink an diese Adresse senden" }),
  ).toBeVisible();

  // Zweiter Versuch: gleiche Meldung, aber sichtbar neu aufgebaut und wieder fokussiert
  await box.evaluate((el) => el.setAttribute("data-old", "1"));
  await page.getByLabel("Passwort", { exact: true }).fill("noch-ein-Versuch-1");
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  await expect(page.locator("[role=alert][data-old]")).toHaveCount(0);
  await expect(alertOf(page)).toBeFocused();
  expect(page.url()).toBe(`${APP_URL}/login`);

  // Genau eine Mail (Limit je Adresse), mit eigenem Text
  const link = await linkFromMail(email, MAGIC_LINK, since);
  await page.waitForTimeout(1500);
  const mails = await mailsTo(email, since);
  expect(mails).toHaveLength(1);
  expect(mails[0]!.Subject).toBe("Dein Anmeldelink für wytboard – Passwort festlegen");
  expect(await mailText(mails[0]!.ID)).toContain(
    "Du hast noch kein Passwort – mit diesem Link meldest du dich an und legst eins fest.",
  );
  expect(link).toContain(encodeURIComponent("/passwort-festlegen"));

  // Knopf unter der Meldung schickt einen normalen Anmeldelink an die getippte Adresse
  await page.getByRole("button", { name: "Anmeldelink an diese Adresse senden" }).click();
  await expect(page.getByRole("heading", { name: "Schau in dein Postfach" })).toBeVisible();
  await expect(page.getByText(`an ${email} geschickt`)).toBeVisible();

  // Link aus der automatischen Mail → Passwort festlegen → App
  await page.goto(link);
  await expect(page).toHaveURL(`${APP_URL}/passwort-festlegen`);
  await setInitialPassword(page);
  await expect(page.getByLabel("Name des Workspaces")).toBeVisible();

  // Ab jetzt klappt die Passwort-Anmeldung
  await page.context().clearCookies();
  await signInWithPassword(page, email);
  await expect(page.getByLabel("Name des Workspaces")).toBeVisible();
});

test("Einladungslink: Konto ohne Passwort legt erst eins fest, dann beitreten", async ({
  browser,
}) => {
  const owner = await (await browser.newContext()).newPage();
  await newUserWithWorkspace(owner, uniqueEmail("pw-owner"));
  const bob = uniqueEmail("pw-bob");
  const since = new Date(Date.now() - 1000);
  await owner.getByRole("link", { name: "Mitglieder" }).click();
  await owner.getByLabel("E-Mail-Adressen").fill(bob);
  await owner.getByRole("button", { name: "Einladen" }).click();
  const invite = await linkFromMail(bob, INVITE_LINK, since);
  const invitePath = new URL(invite).pathname;

  const b = await (await browser.newContext()).newPage();
  await b.goto(invite);
  await b.getByRole("link", { name: "Anmelden" }).click();
  await signIn(b, bob, invitePath, { setPassword: false });
  await expect(b).toHaveURL(`${APP_URL}/passwort-festlegen?next=${encodeURIComponent(invitePath)}`);
  await setInitialPassword(b);
  await expect(b).toHaveURL(`${APP_URL}${invitePath}`);
  await b.getByRole("button", { name: "Workspace beitreten" }).click();
  await expect(b.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
});

test("Einstellungen: Passwort ändern beendet die anderen Sitzungen", async ({ browser }) => {
  const email = uniqueEmail("pw-wechsel");
  const a = await (await browser.newContext()).newPage();
  await newUserWithWorkspace(a, email);

  // Zweites Gerät, mit Passwort angemeldet
  const other = await (await browser.newContext()).newPage();
  await signInWithPassword(other, email);
  await expect(other.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
  const dashboard = other.url();

  // Kopfzeile → Einstellungen, Abschnitt Passwort (per Tastatur erreichbar)
  await a.getByRole("link", { name: /Konto und Passwort/ }).click();
  await expect(a.getByRole("heading", { name: "Passwort", exact: true })).toBeVisible();

  const newPassword = "ganz-neues-Passwort-2";
  await a.getByLabel("Aktuelles Passwort", { exact: true }).fill("das-ist-falsch");
  await a.getByLabel("Neues Passwort", { exact: true }).fill(newPassword);
  await a.getByLabel("Neues Passwort wiederholen", { exact: true }).fill(newPassword);
  await a.getByRole("button", { name: "Passwort ändern" }).click();
  await expect(alertOf(a)).toHaveText("Das aktuelle Passwort stimmt nicht.");

  await a.getByLabel("Aktuelles Passwort", { exact: true }).fill(TEST_PASSWORD);
  await a.getByRole("button", { name: "Passwort ändern" }).click();
  await expect(a.getByRole("status").filter({ hasText: "Passwort geändert" })).toBeVisible();
  await expect(a.getByLabel("Aktuelles Passwort", { exact: true })).toHaveValue("");

  // Dieses Gerät bleibt angemeldet, das andere nicht
  await a.reload();
  await expect(a.getByRole("heading", { name: "Einstellungen" })).toBeVisible();
  await other.goto(dashboard);
  await expect(other).toHaveURL(/\/login\?next=/);

  // Altes Passwort gilt nicht mehr, neues schon
  await signInWithPassword(other, email);
  await expect(alertOf(other)).toContainText("stimmt nicht");
  await signInWithPassword(other, email, newPassword);
  await expect(other.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
});

test("Passwort vergessen: Link per Mail, einmal nutzbar, beendet alle Sitzungen", async ({
  browser,
}) => {
  const email = uniqueEmail("pw-reset");
  const a = await (await browser.newContext()).newPage();
  await newUserWithWorkspace(a, email);
  const dashboard = a.url();

  // Einstellungen: „Passwort zurücksetzen“ schickt den Link an die eigene Adresse
  let since = new Date(Date.now() - 1000);
  await a.goto(`${dashboard}/einstellungen`);
  await a.getByRole("button", { name: "Passwort zurücksetzen" }).click();
  await expect(a.getByRole("status")).toContainText(`Link zum Zurücksetzen an ${email}`);
  await linkFromMail(email, RESET_LINK, since);

  // Login-Seite: „Passwort vergessen?“ – unbekannte Adresse bekommt dieselbe Antwort
  const anon = await (await browser.newContext()).newPage();
  await anon.goto(`${APP_URL}/login`);
  await anon.getByRole("link", { name: "Passwort vergessen?" }).click();
  await expect(anon.getByRole("heading", { name: "Passwort vergessen" })).toBeVisible();
  await anon.getByLabel("E-Mail-Adresse").fill(uniqueEmail("unbekannt"));
  await anon.getByRole("button", { name: "Link zum Zurücksetzen senden" }).click();
  await expect(anon.getByRole("status")).toContainText("ist der Link jetzt unterwegs");

  await anon.goto(`${APP_URL}/passwort-vergessen`);
  since = new Date(Date.now() - 1000);
  await anon.getByLabel("E-Mail-Adresse").fill(email);
  await anon.getByRole("button", { name: "Link zum Zurücksetzen senden" }).click();
  await expect(anon.getByRole("status")).toContainText("ist der Link jetzt unterwegs");
  const link = await linkFromMail(email, RESET_LINK, since);

  await anon.goto(link);
  await expect(anon.getByRole("heading", { name: "Neues Passwort festlegen" })).toBeVisible();
  // Token verschwindet aus der Adresszeile
  await expect(anon).toHaveURL(`${APP_URL}/passwort-neu`);
  const newPassword = "zurueckgesetzt-Passwort-3";
  await anon.getByLabel("Neues Passwort", { exact: true }).fill(newPassword);
  await anon.getByLabel("Passwort wiederholen", { exact: true }).fill(newPassword);
  await anon.getByRole("button", { name: "Neues Passwort speichern" }).click();
  await expect(anon).toHaveURL(`${APP_URL}/login?zurueckgesetzt=1`);
  await expect(anon.getByRole("status")).toContainText("Dein Passwort ist geändert");

  // Alle Sitzungen beendet – auch die erste
  await a.goto(dashboard);
  await expect(a).toHaveURL(/\/login\?next=/);

  // Link ist verbraucht: der zweite Versuch scheitert
  await anon.goto(link);
  await anon.getByLabel("Neues Passwort", { exact: true }).fill("noch-ein-Passwort-4");
  await anon.getByLabel("Passwort wiederholen", { exact: true }).fill("noch-ein-Passwort-4");
  await anon.getByRole("button", { name: "Neues Passwort speichern" }).click();
  await expect(alertOf(anon)).toContainText("abgelaufen oder wurde schon benutzt");

  // Neues Passwort gilt
  await signInWithPassword(anon, email, newPassword);
  await expect(anon.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
});

test("Anmeldeseite: Passwort ist der Hauptweg, Anmeldelink bleibt", async ({ page, browser }) => {
  await page.goto(`${APP_URL}/login`);
  await expect(page.getByLabel("E-Mail-Adresse")).toHaveAttribute("autocomplete", "username");
  await expect(page.getByLabel("Passwort", { exact: true })).toHaveAttribute(
    "autocomplete",
    "current-password",
  );
  await expect(page.getByRole("button", { name: "Anmelden", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ohne Passwort per Link anmelden" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Passwort vergessen?" })).toBeVisible();

  // Ohne JavaScript (= vor der Hydrierung): Formular per POST, Absende-Knopf gesperrt
  const noJs = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  for (const path of ["/login", "/passwort-vergessen"]) {
    await noJs.goto(`${APP_URL}${path}`);
    const form = noJs.locator("form:has(#email)");
    await expect(form).toHaveAttribute("method", "post");
    await expect(form.locator("button[type=submit]")).toBeDisabled();
  }
});
