import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { APP_URL } from "../playwright.config";
import {
  CONFIRM_LINK,
  INVITE_LINK,
  MAGIC_LINK,
  NO_ACCOUNT_SUBJECT,
  REGISTER_LINK,
  TEST_PASSWORD,
  confirmRegistration,
  linkFromMail,
  mailText,
  mailsTo,
  register,
  signIn,
  signInWithPassword,
  submitRegistration,
  uniqueEmail,
} from "./helpers/auth";

/*
 * Registrierung mit Bestätigungslink (ADR-005): Name, E-Mail, Passwort → Mail → Bestätigungsseite
 * mit dem Passwort der Registrierung → Konto, angemeldet, Onboarding.
 */

const alertOf = (page: Page) => page.getByRole("alert").filter({ hasText: /\S/ });

async function expectNoAxeViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
}

async function newPage(browser: Browser, colorScheme: "light" | "dark" = "light") {
  const context = await browser.newContext({ colorScheme, reducedMotion: "reduce" });
  return context.newPage();
}

test("Registrieren → Mail → Bestätigen (erst falsches, dann richtiges Passwort) → Onboarding", async ({
  browser,
}) => {
  const page = await newPage(browser);
  const email = uniqueEmail("reg-neu");

  // Von der Anmeldeseite zur Registrierung – per Tastatur
  await page.goto(`${APP_URL}/login`);
  await page.getByRole("link", { name: "Registrieren" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(`${APP_URL}/registrieren`);
  await expect(page.getByRole("heading", { name: "Registrieren" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Datenschutzerklärung" })).toHaveAttribute(
    "href",
    /\/datenschutz$/,
  );
  await expectNoAxeViolations(page);

  // Client-Validierung: zu kurzes Passwort
  await page.getByLabel("Name", { exact: true }).fill("Erika Muster");
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByLabel("Passwort", { exact: true }).fill("kurz");
  await page.getByRole("button", { name: "Registrieren", exact: true }).click();
  await expect(alertOf(page)).toHaveText("Das Passwort braucht mindestens 10 Zeichen.");
  await expect(page.getByLabel("Passwort", { exact: true })).toHaveAttribute(
    "autocomplete",
    "new-password",
  );

  // Abschicken per Enter im Passwortfeld
  const since = new Date(Date.now() - 1000);
  await page.getByLabel("Passwort", { exact: true }).fill(TEST_PASSWORD);
  await page.getByLabel("Passwort", { exact: true }).press("Enter");
  await expect(page.getByRole("heading", { name: "Schau in dein Postfach" })).toBeVisible();
  await expect(page.getByText(`E-Mail an ${email} geschickt`)).toBeVisible();

  const link = await linkFromMail(email, CONFIRM_LINK, since);
  const [mail] = await mailsTo(email, since);
  expect(mail!.Subject).toBe("Bestätige deine Registrierung bei wytboard");

  // Noch kein Konto: Anmelden mit dem Passwort scheitert
  const other = await newPage(browser);
  await signInWithPassword(other, email);
  await expect(alertOf(other)).toContainText("stimmt nicht");

  // Link-Scanner: Aufruf allein ändert nichts
  const scanner = await newPage(browser);
  await scanner.goto(link);
  await expect(scanner.getByRole("button", { name: "Konto anlegen" })).toBeVisible();
  await scanner.context().close();

  // Falsches Passwort: allgemeine Meldung, Link bleibt gültig
  await confirmRegistration(page, link, "falsches-Passwort-1");
  await expect(alertOf(page)).toContainText("Das Passwort passt nicht zu dieser Registrierung.");
  await expect(alertOf(page)).toBeFocused();
  // Token verschwindet aus der Adresszeile
  await expect(page).toHaveURL(`${APP_URL}/registrieren/bestaetigen`);
  await expectNoAxeViolations(page);

  await page.getByLabel("Passwort", { exact: true }).fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Konto anlegen" }).click();
  await expect(page).toHaveURL(`${APP_URL}/onboarding`);
  await expect(page.getByRole("heading", { name: "Willkommen bei wytboard" })).toBeVisible();
  // Name aus der Registrierung, kein „Passwort festlegen“
  await expect(page.getByLabel("Dein Name")).toHaveValue("Erika Muster");
  await page.getByLabel("Name des Workspaces").fill(`Reg ${Date.now().toString(36)}`);
  await page.getByRole("button", { name: "Workspace anlegen" }).click();
  await expect(page.getByRole("heading", { name: "Alle Boards" })).toBeVisible();

  // Link ist verbraucht
  const again = await newPage(browser);
  await confirmRegistration(again, link);
  await expect(alertOf(again)).toContainText("abgelaufen, wurde schon benutzt oder ist gesperrt");
  await expect(again.getByRole("link", { name: "Neu registrieren" })).toBeVisible();

  // Anmeldung mit dem gewählten Passwort klappt jetzt
  await signInWithPassword(other, email);
  await expect(other.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
});

test("Nach fünf falschen Passwörtern ist der Link gesperrt", async ({ page }) => {
  const email = uniqueEmail("reg-sperre");
  const since = await register(page, email);
  const link = await linkFromMail(email, CONFIRM_LINK, since);
  await confirmRegistration(page, link, "falsch-falsch-1");
  for (let i = 2; i <= 4; i++) {
    await expect(alertOf(page)).toContainText("passt nicht");
    await page.getByLabel("Passwort", { exact: true }).fill(`falsch-falsch-${i}`);
    await page.getByRole("button", { name: "Konto anlegen" }).click();
  }
  await expect(alertOf(page)).toContainText("passt nicht");
  await page.getByLabel("Passwort", { exact: true }).fill("falsch-falsch-5");
  await page.getByRole("button", { name: "Konto anlegen" }).click();
  await expect(alertOf(page)).toContainText("gesperrt");
  // Auch das richtige Passwort hilft dann nicht mehr
  await confirmRegistration(page, link);
  await expect(alertOf(page)).toContainText("gesperrt");
});

test("Vorhandenes Konto: gleiche Antwort, Mail „schon ein Konto“ mit Links, höchstens einmal", async ({
  browser,
}) => {
  const email = uniqueEmail("reg-da");
  const owner = await newPage(browser);
  await signIn(owner, email);
  await owner.context().close();

  const page = await newPage(browser);
  const unknown = uniqueEmail("reg-unbekannt");
  await register(page, unknown);
  const neutral = await page.getByRole("status").textContent();

  const since = await register(page, email);
  expect(await page.getByRole("status").textContent()).toBe(neutral!.replace(unknown, email));

  // Der Anmeldelink von eben kann noch im Zeitfenster liegen – nur Registrierungs-Mails zählen
  const registrationMails = async () =>
    (await mailsTo(email, since)).filter((m) => !m.Subject.startsWith("Dein Anmeldelink"));
  await expect
    .poll(async () => (await registrationMails()).map((m) => m.Subject))
    .toEqual(["Du hast schon ein wytboard-Konto"]);
  const [mail] = await registrationMails();
  const text = await mailText(mail!.ID);
  expect(text).toContain(`${APP_URL}/login`);
  expect(text).toContain(`${APP_URL}/passwort-vergessen`);
  expect(text).not.toMatch(CONFIRM_LINK);

  // Zweiter Versuch: dieselbe Antwort, aber keine weitere Mail (Schutz des Postfachs)
  await page.getByRole("button", { name: "Andere Adresse verwenden" }).click();
  await submitRegistration(page, email);
  await page.waitForTimeout(1500);
  expect(await registrationMails()).toHaveLength(1);
});

test("Anmeldelink ohne Konto: gleiche Antwort, kein Konto, Hinweis mit Link zur Registrierung", async ({
  browser,
}) => {
  const page = await newPage(browser);
  const email = uniqueEmail("ml-neu");
  const invitePath = "/invite/gibt-es-nicht";
  const since = new Date(Date.now() - 1000);
  await page.goto(`${APP_URL}/login?next=${encodeURIComponent(invitePath)}`);
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByRole("button", { name: "Ohne Passwort per Link anmelden" }).click();
  // Dieselbe Antwort wie für ein vorhandenes Konto (keine Nutzer-Aufzählung)
  await expect(page.getByRole("heading", { name: "Schau in dein Postfach" })).toBeVisible();
  await expect(page.getByText(`E-Mail an ${email} geschickt`)).toBeVisible();

  // Statt eines Anmeldelinks der Hinweis mit Link zur Registrierung (Adresse im Fragment)
  await expect
    .poll(async () => (await mailsTo(email, since)).map((m) => m.Subject))
    .toEqual([NO_ACCOUNT_SUBJECT]);
  const [mail] = await mailsTo(email, since);
  const text = await mailText(mail!.ID);
  expect(text).not.toMatch(MAGIC_LINK);
  const link = text.match(REGISTER_LINK)?.[0];
  expect(link).toBe(
    `${APP_URL}/registrieren?next=${encodeURIComponent(invitePath)}#email=${encodeURIComponent(email)}`,
  );

  // Zweite Anforderung: wieder dieselbe Antwort, aber keine weitere Mail (Schutz des Postfachs)
  await page.getByRole("button", { name: "Andere Adresse verwenden" }).click();
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByRole("button", { name: "Ohne Passwort per Link anmelden" }).click();
  await expect(page.getByRole("heading", { name: "Schau in dein Postfach" })).toBeVisible();
  await page.waitForTimeout(1500);
  expect(await mailsTo(email, since)).toHaveLength(1);

  // Es ist kein Konto entstanden: Registrieren über den Link legt es erst nach der Bestätigung an
  await page.goto(link!);
  await expect(page.getByLabel("E-Mail-Adresse")).toHaveValue(email);
  expect(new URL(page.url()).hash).toBe("");
  const registeredAt = new Date(Date.now() - 1000);
  await submitRegistration(page, email, { name: "Neu" });
  // Mail „Bestätige deine Registrierung“, nicht „Du hast schon ein Konto“
  const confirm = await linkFromMail(email, CONFIRM_LINK, registeredAt);
  expect(confirm).toContain(`?next=${encodeURIComponent(invitePath)}#token=`);
  await confirmRegistration(page, confirm);
  await expect(page).toHaveURL(`${APP_URL}${invitePath}`);

  // Ab jetzt gibt es das Konto: der Anmeldelink kommt an
  await page.context().clearCookies();
  const linkAt = new Date(Date.now() - 1000);
  await page.goto(`${APP_URL}/login`);
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByRole("button", { name: "Ohne Passwort per Link anmelden" }).click();
  await page.goto(await linkFromMail(email, MAGIC_LINK, linkAt));
  await expect(page.getByLabel("Name des Workspaces")).toBeVisible();
});

test("Einladung: Registrieren statt Anmelden, nach der Bestätigung beitreten", async ({
  browser,
}) => {
  const owner = await newPage(browser);
  await signIn(owner, uniqueEmail("reg-owner"));
  await owner.getByLabel("Name des Workspaces").fill(`Einl ${Date.now().toString(36)}`);
  await owner.getByRole("button", { name: "Workspace anlegen" }).click();
  await expect(owner.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
  const bob = uniqueEmail("reg-bob");
  const invitedAt = new Date(Date.now() - 1000);
  await owner.getByRole("link", { name: "Mitglieder" }).click();
  await owner.getByLabel("E-Mail-Adressen").fill(bob);
  await owner.getByRole("button", { name: "Einladen" }).click();
  const invitePath = new URL(await linkFromMail(bob, INVITE_LINK, invitedAt)).pathname;

  const b = await newPage(browser);
  await b.goto(`${APP_URL}${invitePath}`);
  await b.getByRole("link", { name: "Registrieren" }).click();
  await expect(b).toHaveURL(`${APP_URL}/registrieren?next=${encodeURIComponent(invitePath)}`);
  const since = new Date(Date.now() - 1000);
  await submitRegistration(b, bob, { name: "Bob" });
  const link = await linkFromMail(bob, CONFIRM_LINK, since);
  expect(link).toContain(`?next=${encodeURIComponent(invitePath)}#token=`);

  await confirmRegistration(b, link);
  await expect(b).toHaveURL(`${APP_URL}${invitePath}`);
  await b.getByRole("button", { name: "Workspace beitreten" }).click();
  await expect(b.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
});

test("Domain-Beitritt: bestätigte Adresse bekommt nach der Registrierung das Angebot", async ({
  browser,
}) => {
  const run = Date.now().toString(36);
  const domain = `reg-${run}.example.test`;
  const workspace = `Reg Domain ${run}`;
  const admin = await newPage(browser);
  await signIn(admin, `admin@${domain}`);
  await admin.getByLabel("Name des Workspaces").fill(workspace);
  await admin.getByRole("button", { name: "Workspace anlegen" }).click();
  await expect(admin.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
  const slug = new URL(admin.url()).pathname.split("/")[2]!;
  await admin.goto(`${APP_URL}/w/${slug}/mitglieder`);
  await admin.getByLabel(`Kollegen mit @${domain} dürfen beitreten`).check();
  await admin
    .getByRole("form", { name: "Beitritt über die Firmen-Domain" })
    .getByRole("button", { name: "Speichern" })
    .click();
  await expect(admin.getByRole("status")).toContainText("dürfen jetzt beitreten");

  const colleague = await newPage(browser, "dark");
  const email = `kollegin@${domain}`;
  const since = await register(colleague, email);
  await confirmRegistration(colleague, await linkFromMail(email, CONFIRM_LINK, since));
  await expect(colleague).toHaveURL(`${APP_URL}/onboarding`);
  await expect(
    colleague.getByRole("heading", { name: `Dein Team arbeitet schon in „${workspace}“.` }),
  ).toBeVisible();
});

test("Anmeldeseite: Passwort, Anmeldelink, Google und Registrieren; hell und dunkel ohne Befund", async ({
  browser,
}) => {
  for (const scheme of ["light", "dark"] as const) {
    const page = await newPage(browser, scheme);
    await page.goto(`${APP_URL}/login?next=%2Fneu`);
    await expect(page.getByRole("button", { name: "Anmelden", exact: true })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Ohne Passwort per Link anmelden" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Mit Google anmelden" })).toBeVisible();
    // Rücksprungziel geht mit zur Registrierung und zurück zur Anmeldung
    await expect(page.getByRole("link", { name: "Registrieren" })).toHaveAttribute(
      "href",
      "/registrieren?next=%2Fneu",
    );
    await expectNoAxeViolations(page);

    await page.goto(`${APP_URL}/registrieren?next=%2Fneu`);
    await expect(page.getByRole("link", { name: "Anmelden" })).toHaveAttribute(
      "href",
      "/login?next=%2Fneu",
    );
    await expectNoAxeViolations(page);
    await page.goto(`${APP_URL}/registrieren/bestaetigen`);
    await expect(alertOf(page)).toContainText("abgelaufen");
    await expectNoAxeViolations(page);
    await page.context().close();
  }

  // Google-Knopf startet die Anmeldung bei Google (Weiterleitung abgefangen)
  const page = await newPage(browser);
  await page.route(/accounts\.google\.com/, (route) => route.abort());
  await page.goto(`${APP_URL}/login`);
  const toGoogle = page.waitForRequest(/accounts\.google\.com/);
  await page.getByRole("button", { name: "Mit Google anmelden" }).click();
  expect(new URL((await toGoogle).url()).hostname).toBe("accounts.google.com");

  // Ohne JavaScript: Formular per POST, Absenden gesperrt (Passwort nie in der URL)
  const noJs = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  await noJs.goto(`${APP_URL}/registrieren`);
  const form = noJs.locator("form:has(#email)");
  await expect(form).toHaveAttribute("method", "post");
  await expect(form.locator("button[type=submit]")).toBeDisabled();
});
