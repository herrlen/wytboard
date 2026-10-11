import { expect, test } from "@playwright/test";
import { APP_URL } from "../playwright.config";
import { INVITE_LINK, linkFromMail, signIn, uniqueEmail } from "./helpers/auth";

test("Done Sprint 1: Workspace, 3 Boards, Einladung – zweiter Nutzer sieht die Boards", async ({
  browser,
}) => {
  const alice = uniqueEmail("alice");
  const bob = uniqueEmail("bob");
  const workspaceName = `Team ${Date.now().toString(36)}`;

  // Alice meldet sich an und legt einen Workspace an.
  const a = await (await browser.newContext()).newPage();
  await signIn(a, alice);
  await expect(a.getByRole("heading", { name: "Willkommen bei wytboard" })).toBeVisible();
  await a.getByLabel("Dein Name").fill("Alice");
  await a.getByLabel("Name des Workspaces").fill(workspaceName);
  await a.getByRole("button", { name: "Workspace anlegen" }).click();
  await expect(a.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
  const dashboardUrl = a.url();

  // Drei Boards anlegen (Free-Plan-Limit).
  for (const title of ["Retro", "Roadmap", "Ideen"]) {
    await a.goto(dashboardUrl);
    await a.getByLabel("Neues Board").fill(title);
    await a.getByRole("button", { name: "+ Neues Board" }).click();
    await expect(a.getByRole("heading", { name: title })).toBeVisible();
  }
  await a.goto(dashboardUrl);
  await expect(a.getByText("3 von 3 Boards")).toBeVisible();

  // Ein viertes Board scheitert am Limit.
  await a.getByLabel("Neues Board").fill("Zu viel");
  await a.getByRole("button", { name: "+ Neues Board" }).click();
  await expect(a.getByRole("alert").filter({ hasText: "Free-Plan" })).toBeVisible();

  // Bob einladen.
  const since = new Date(Date.now() - 1000);
  await a.getByRole("link", { name: "Mitglieder" }).click();
  await a.getByLabel("E-Mail-Adressen").fill(bob);
  await a.getByRole("button", { name: "Einladen" }).click();
  await expect(a.getByRole("status")).toContainText(bob);
  const invite = await linkFromMail(bob, INVITE_LINK, since);

  // Bob öffnet die Einladung, meldet sich an, tritt bei und sieht die drei Boards.
  const b = await (await browser.newContext()).newPage();
  await b.goto(invite);
  await b.getByRole("link", { name: "Anmelden" }).click();
  await signIn(b, bob, new URL(invite).pathname);
  await b.getByRole("button", { name: "Workspace beitreten" }).click();
  await expect(b.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
  for (const title of ["Retro", "Roadmap", "Ideen"]) {
    await expect(b.getByRole("link", { name: new RegExp(title) })).toBeVisible();
  }
});

test("Nicht-Mitglied bekommt 404 für fremde Workspaces und Boards", async ({ browser }) => {
  const owner = await (await browser.newContext()).newPage();
  await signIn(owner, uniqueEmail("owner"));
  await owner.getByLabel("Name des Workspaces").fill(`Geheim ${Date.now().toString(36)}`);
  await owner.getByRole("button", { name: "Workspace anlegen" }).click();
  await expect(owner.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
  const dashboard = owner.url();
  await owner.getByLabel("Neues Board").fill("Intern");
  await owner.getByRole("button", { name: "+ Neues Board" }).click();
  await expect(owner.getByRole("heading", { name: "Intern" })).toBeVisible();
  const boardUrl = owner.url();

  const stranger = await (await browser.newContext()).newPage();
  await signIn(stranger, uniqueEmail("fremd"));
  for (const url of [dashboard, boardUrl]) {
    await stranger.goto(url);
    await expect(stranger.getByRole("heading", { name: "Nicht gefunden" })).toBeVisible();
  }
});

test("Ohne Anmeldung leitet das Dashboard zum Login", async ({ page }) => {
  await page.goto(`${APP_URL}/w/irgendwas`);
  await expect(page).toHaveURL(/\/login\?next=/);
});
