import { createHash, randomBytes } from "node:crypto";
import { expect, test, type Browser } from "@playwright/test";
import { hashPassword } from "better-auth/crypto";
import { createDb, savePendingRegistration } from "@wytboard/db";
import { APP_URL, DATABASE_URL, TESTER_EMAIL } from "../playwright.config";
import { TEST_PASSWORD, confirmRegistration, mailsTo, signIn, uniqueEmail } from "./helpers/auth";

/*
 * Nur Firmen-Adressen (ADR-007): neue Konten und Einladungen nur für Adressen ohne Freemail-Domain.
 * Ausnahmen: SUPERADMIN_EMAILS und TESTER_EMAILS. Ältere Freemail-Konten bleiben nutzbar
 * (domain-beitritt.spec.ts meldet sich mit einem an).
 */

const MESSAGE = "Bitte nutze deine Firmen-E-Mail-Adresse.";
const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function newPage(browser: Browser) {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  return context.newPage();
}

test("Registrierung mit Freemail-Adresse: klare Meldung, keine Mail", async ({ page }) => {
  const email = `wytboard-e2e-${run}@gmail.com`;
  const since = new Date(Date.now() - 1000);
  await page.goto(`${APP_URL}/registrieren`);
  await page.getByLabel("Name", { exact: true }).fill("Erika Muster");
  await page.getByLabel("Firmen-E-Mail-Adresse").fill(email);
  await page.getByLabel("Passwort", { exact: true }).fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Registrieren", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: MESSAGE })).toBeVisible();
  await expect(page.getByLabel("Firmen-E-Mail-Adresse")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByRole("heading", { name: "Schau in dein Postfach" })).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(await mailsTo(email, since)).toEqual([]);
});

test("Datenbank-Hook: auch eine ältere offene Freemail-Registrierung legt kein Konto an", async ({
  page,
}) => {
  // So, als hätte jemand sich vor der Umstellung registriert und bestätigt erst jetzt
  const email = `wytboard-e2e-alt-${run}@web.de`;
  const token = randomBytes(32).toString("base64url");
  const db = createDb(DATABASE_URL, { max: 1 });
  try {
    await savePendingRegistration(db, {
      email,
      name: "Alt",
      passwordHash: await hashPassword(TEST_PASSWORD),
      tokenHash: createHash("sha256").update(token).digest("hex"),
    });
  } finally {
    await db.$client.end();
  }
  await confirmRegistration(page, `${APP_URL}/registrieren/bestaetigen#token=${token}`);
  await expect(page.getByRole("alert").filter({ hasText: MESSAGE })).toBeVisible();
  await expect(page).toHaveURL(/\/registrieren\/bestaetigen/);
});

test("Einladung an Freemail-Adressen wird abgelehnt, Test-Konten aus TESTER_EMAILS gehen", async ({
  browser,
}) => {
  const owner = await newPage(browser);
  await signIn(owner, uniqueEmail("firma-owner"));
  await owner.getByLabel("Name des Workspaces").fill(`Firma ${run}`);
  await owner.getByRole("button", { name: "Workspace anlegen" }).click();
  await expect(owner.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
  await owner.getByRole("link", { name: "Mitglieder" }).click();

  const colleague = uniqueEmail("firma-kollege");
  const freemail = `wytboard-e2e-${run}@gmx.de`;
  const since = new Date(Date.now() - 1000);
  await owner.getByLabel("E-Mail-Adressen").fill(`${colleague}, ${freemail}`);
  await owner.getByRole("button", { name: "Einladen" }).click();
  const alert = owner.getByRole("alert").filter({ hasText: "Bitte nutze Firmen-E-Mail-Adressen." });
  await expect(alert).toContainText(freemail);
  await expect(owner.getByText("Offene Einladungen")).toHaveCount(0);
  await owner.waitForTimeout(500);
  // Die ganze Eingabe gilt nicht – auch die Firmen-Adresse bekommt (noch) keine Mail
  expect(await mailsTo(colleague, since)).toEqual([]);
  expect(await mailsTo(freemail, since)).toEqual([]);

  // Ausnahme aus der Env (TESTER_EMAILS, Freemail-Domain)
  await owner.getByLabel("E-Mail-Adressen").fill(TESTER_EMAIL);
  await owner.getByRole("button", { name: "Einladen" }).click();
  await expect(owner.getByRole("status")).toContainText(`Einladung verschickt an: ${TESTER_EMAIL}`);
  await owner.context().close();
});

test("Google: Fehlerweg führt zur Anmeldeseite mit derselben Meldung", async ({
  page,
  context,
}) => {
  await page.goto(`${APP_URL}/login`);
  // Der Knopf schickt die Anmeldeseite als Fehlerziel mit; Google selbst fangen wir ab
  await page.route(/accounts\.google\.com/, (route) => route.abort());
  const request = page.waitForRequest(
    (r) => r.url().endsWith("/api/auth/sign-in/social") && r.method() === "POST",
  );
  await page.getByRole("button", { name: "Mit Google anmelden" }).click();
  const body = (await request).postDataJSON() as { errorCallbackURL?: string };
  expect(body.errorCallbackURL).toBe("/login");

  // So kommt Better Auth zurück, wenn der Datenbank-Hook ein Freemail-Konto ablehnt
  const back = await context.newPage();
  await back.goto(`${APP_URL}/login?error=COMPANY_EMAIL_REQUIRED&error_description=x`);
  await expect(back.getByRole("alert").filter({ hasText: MESSAGE })).toBeVisible();
});
