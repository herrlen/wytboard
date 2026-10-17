import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { APP_URL, SUPERADMIN_EMAIL } from "../playwright.config";
import { signIn, uniqueEmail } from "./helpers/auth";
import { createBoard } from "./helpers/board";

/*
 * Betreiber-Übersicht /admin (ADR-003). Der Betreiber steht in SUPERADMIN_EMAILS (playwright.config
 * bzw. CI). Kundinnen und Abgemeldete erfahren nicht, dass es /admin gibt.
 */
const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const WORKSPACE = `Kunde ${run}`;
const BOARD_TITLE = `Geheimes Board ${run}`;

async function expectNoAxeViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
}

/** API-Status aus dem Browser (app.localhost löst nur Chromium auf, nicht Node). */
function apiStatus(page: Page, path: string): Promise<number> {
  return page.evaluate(async (url) => (await fetch(url)).status, path);
}

async function newPage(browser: Browser) {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  return context.newPage();
}

test("/admin: nur Kennzahlen, Sperren, Entsperren und Löschen; für alle anderen 404", async ({
  browser,
}) => {
  // Kundin mit Workspace und einem Board
  const customer = await newPage(browser);
  const customerEmail = uniqueEmail("kundin");
  await signIn(customer, customerEmail);
  await customer.getByLabel("Dein Name").fill("Kundin");
  await customer.getByLabel("Name des Workspaces").fill(WORKSPACE);
  await customer.getByRole("button", { name: "Workspace anlegen" }).click();
  await expect(customer.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
  const slug = new URL(customer.url()).pathname.split("/")[2]!;
  await createBoard(customer, BOARD_TITLE);
  const boardId = new URL(customer.url()).pathname.split("/")[2]!;

  // Kundin und Abgemeldete: 404, keine Weiterleitung zum Login
  expect((await customer.goto(`${APP_URL}/admin`))?.status()).toBe(404);
  const anonymous = await newPage(browser);
  expect((await anonymous.goto(`${APP_URL}/admin`))?.status()).toBe(404);
  expect(new URL(anonymous.url()).pathname).toBe("/admin");

  // Betreiber
  const operator = await newPage(browser);
  await signIn(operator, SUPERADMIN_EMAIL);
  await operator.goto(`${APP_URL}/admin?q=${encodeURIComponent(slug)}`);
  await expect(operator.getByRole("heading", { name: "Betreiber-Übersicht" })).toBeVisible();
  await expect(operator.getByText("1 Workspace", { exact: true })).toBeVisible();
  const row = operator.getByRole("row", { name: new RegExp(`/${slug}`) });
  await expect(row).toContainText(WORKSPACE);
  await expect(row).toContainText(customerEmail);
  await expect(row.getByRole("cell").nth(2)).toHaveText("1"); // Mitglieder
  await expect(row.getByRole("cell").nth(3)).toHaveText("1"); // Boards
  // Nie Inhalte: kein Board-Titel auf der Seite
  await expect(operator.getByText(BOARD_TITLE)).toHaveCount(0);
  await expectNoAxeViolations(operator);
  await operator.emulateMedia({ colorScheme: "dark" });
  await expectNoAxeViolations(operator);
  await operator.emulateMedia({ colorScheme: "light" });

  // Sperren per Tastatur → Kundin sieht „Workspace gesperrt“, API und Sync-Ticket verweigern
  await row.getByRole("button", { name: `${WORKSPACE} sperren` }).focus();
  await operator.keyboard.press("Enter");
  await expect(operator.getByRole("status")).toHaveText("Workspace gesperrt.");
  await expect(row.getByText("gesperrt", { exact: true })).toBeVisible();

  await customer.goto(`${APP_URL}/w/${slug}`);
  await expect(customer).toHaveURL(`${APP_URL}/gesperrt/${slug}`);
  await expect(customer.getByRole("heading", { name: "Workspace gesperrt" })).toBeVisible();
  await expect(customer.getByText(BOARD_TITLE)).toHaveCount(0);
  await expectNoAxeViolations(customer);
  await customer.goto(`${APP_URL}/b/${boardId}`);
  await expect(customer).toHaveURL(`${APP_URL}/gesperrt/${slug}`);
  for (const path of ["document", "ticket"]) {
    expect(await apiStatus(customer, `/api/boards/${boardId}/${path}`)).toBe(403);
  }

  // Entsperren → alles wieder da
  await row.getByRole("button", { name: `${WORKSPACE} entsperren` }).click();
  await expect(operator.getByRole("status")).toHaveText("Workspace entsperrt.");
  await expect(row.getByText("gesperrt", { exact: true })).toHaveCount(0);
  await customer.goto(`${APP_URL}/w/${slug}`);
  await expect(customer.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
  expect(await apiStatus(customer, `/api/boards/${boardId}/document`)).toBe(200);
  // Die Hinweisseite leitet zurück, sobald nichts mehr gesperrt ist
  await customer.goto(`${APP_URL}/gesperrt/${slug}`);
  await expect(customer).toHaveURL(`${APP_URL}/w/${slug}`);

  // Löschen nur mit exakt passendem Slug
  await row.getByText("Löschen …").click();
  await row.getByRole("textbox", { name: `Slug von ${WORKSPACE} zur Bestätigung` }).fill("falsch");
  await row.getByRole("button", { name: `${WORKSPACE} endgültig löschen` }).click();
  await expect(operator.getByRole("alert").filter({ hasText: "Slug" })).toHaveText(
    "Der Slug stimmt nicht – nichts gelöscht.",
  );
  await expect(row).toBeVisible();

  await row.getByText("Löschen …").click();
  await row.getByRole("textbox", { name: `Slug von ${WORKSPACE} zur Bestätigung` }).fill(slug);
  await row.getByRole("button", { name: `${WORKSPACE} endgültig löschen` }).click();
  await expect(operator.getByRole("status")).toHaveText("Workspace gelöscht.");
  await expect(operator.getByRole("row", { name: new RegExp(`/${slug}`) })).toHaveCount(0);
  expect((await customer.goto(`${APP_URL}/w/${slug}`))?.status()).toBe(404);

  for (const page of [customer, anonymous, operator]) await page.context().close();
});
