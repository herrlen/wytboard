import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { APP_URL } from "../playwright.config";
import { createPasswordlessAccount, mailsTo, mailText, signIn } from "./helpers/auth";

/*
 * Beitritt über die Firmen-Domain (ADR-002). Jede Testreihe nutzt eine eigene Domain – die übrigen
 * Tests melden sich mit @example.test an und dürfen kein Beitrittsangebot sehen.
 */
const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const DOMAIN = `team-${run}.example.test`;
const WORKSPACE = `Domain-Team ${run}`;
const DOMAIN_FORM = "Beitritt über die Firmen-Domain";
const at = (label: string) => `${label}-${run}@${DOMAIN}`;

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

test.describe.configure({ mode: "serial" });

test("Admin schaltet Domain-Beitritt ein, Kollegin tritt nach Bestätigung bei", async ({
  browser,
}) => {
  // Admin legt den Workspace an (noch keine Domain beansprucht → normales Onboarding)
  const admin = await newPage(browser);
  await signIn(admin, at("admin"));
  await expect(admin.getByRole("heading", { name: "Willkommen bei wytboard" })).toBeVisible();
  await admin.getByLabel("Name des Workspaces").fill(WORKSPACE);
  await admin.getByRole("button", { name: "Workspace anlegen" }).click();
  await expect(admin.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
  const slug = new URL(admin.url()).pathname.split("/")[2]!;

  // Mitglieder-Seite: Vorgabe aus, Einschalten per Tastatur
  await admin.goto(`${APP_URL}/w/${slug}/mitglieder`);
  const toggle = admin.getByLabel(`Kollegen mit @${DOMAIN} dürfen beitreten`);
  await expect(toggle).not.toBeChecked();
  await expectNoAxeViolations(admin);
  await toggle.focus();
  await admin.keyboard.press("Space");
  await admin
    .getByRole("form", { name: DOMAIN_FORM })
    .getByRole("button", { name: "Speichern" })
    .click();
  await expect(admin.getByRole("status")).toContainText(
    `Kollegen mit @${DOMAIN} dürfen jetzt beitreten.`,
  );
  await expect(toggle).toBeChecked();

  // Kollegin: neues Konto mit derselben Domain → Angebot statt Workspace-Anlage
  const colleague = await newPage(browser);
  await signIn(colleague, at("kollegin"));
  await expect(colleague).toHaveURL(`${APP_URL}/onboarding`);
  await expect(
    colleague.getByRole("heading", { name: `Dein Team arbeitet schon in „${WORKSPACE}“.` }),
  ).toBeVisible();
  await expectNoAxeViolations(colleague);
  // Nichts passiert ohne Klick: noch kein Mitglied
  await admin.reload();
  await expect(admin.getByText(at("kollegin"))).toHaveCount(0);

  const joinedAt = new Date(Date.now() - 1000);
  await colleague.getByRole("button", { name: "Beitreten" }).click();
  await expect(colleague).toHaveURL(`${APP_URL}/w/${slug}`);
  await expect(colleague.getByRole("heading", { name: "Alle Boards" })).toBeVisible();

  // Der Admin erfährt per Mail, wer über die Domain beigetreten ist
  await expect
    .poll(async () => (await mailsTo(at("admin"), joinedAt)).map((m) => m.Subject))
    .toContainEqual(expect.stringContaining(`ist „${WORKSPACE}“ beigetreten`));
  const [mail] = await mailsTo(at("admin"), joinedAt);
  expect(await mailText(mail!.ID)).toContain(at("kollegin"));

  await admin.reload();
  const row = admin.getByRole("listitem").filter({ hasText: at("kollegin") });
  await expect(row.getByLabel(/Rolle ändern/)).toHaveValue("member");

  await admin.context().close();
  await colleague.context().close();
});

test("Dunkel: Angebot, eigener Workspace trotzdem, Domain schon vergeben, Umschalter", async ({
  browser,
}) => {
  const page = await newPage(browser, "dark");
  await signIn(page, at("dritter"));
  await expect(
    page.getByRole("heading", { name: `Dein Team arbeitet schon in „${WORKSPACE}“.` }),
  ).toBeVisible();
  await expectNoAxeViolations(page);

  // Zweitoption: eigener Workspace
  await page.getByRole("link", { name: "Trotzdem eigenen Workspace anlegen" }).click();
  await page.getByLabel("Name des Workspaces").fill(`Eigen ${run}`);
  await page.getByRole("button", { name: "Workspace anlegen" }).click();
  await expect(page.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
  const ownSlug = new URL(page.url()).pathname.split("/")[2]!;

  // Dieselbe Domain kann kein zweiter Workspace beanspruchen
  await page.goto(`${APP_URL}/w/${ownSlug}/mitglieder`);
  await expectNoAxeViolations(page);
  await page.getByLabel(`Kollegen mit @${DOMAIN} dürfen beitreten`).check();
  await page
    .getByRole("form", { name: DOMAIN_FORM })
    .getByRole("button", { name: "Speichern" })
    .click();
  await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toContainText(
    `Die Domain @${DOMAIN} gehört schon zu einem anderen Workspace.`,
  );
  await expect(page.getByLabel(`Kollegen mit @${DOMAIN} dürfen beitreten`)).not.toBeChecked();

  // Im Workspace-Umschalter steht das Team weiter zur Wahl – Beitritt erst nach Bestätigung
  await page.locator("summary").filter({ hasText: "Workspace wechseln" }).click();
  await page.getByRole("link", { name: `Beitreten: ${WORKSPACE}` }).click();
  await expect(
    page.getByRole("heading", { name: `Dein Team arbeitet schon in „${WORKSPACE}“.` }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Beitreten" }).click();
  await expect(page.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
  await expect(page).not.toHaveURL(new RegExp(`/w/${ownSlug}$`));
  await page.context().close();
});

test("Ausgeschaltet: kein Angebot mehr, Freemail kann nicht beanspruchen", async ({ browser }) => {
  // Admin schaltet aus
  const admin = await newPage(browser);
  await signIn(admin, at("admin"));
  await admin.goto(`${APP_URL}/onboarding?beitreten=1`);
  await expect(admin.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
  await admin.getByRole("link", { name: "Mitglieder" }).click();
  await admin.getByLabel(`Kollegen mit @${DOMAIN} dürfen beitreten`).uncheck();
  await admin
    .getByRole("form", { name: DOMAIN_FORM })
    .getByRole("button", { name: "Speichern" })
    .click();
  await expect(admin.getByRole("status")).toContainText(
    "Beitritt über die Domain ist ausgeschaltet.",
  );
  await admin.context().close();

  const late = await newPage(browser);
  await signIn(late, at("spaet"));
  await expect(late.getByRole("heading", { name: "Willkommen bei wytboard" })).toBeVisible();
  await late.context().close();

  // Freemail-Adresse (älteres Konto – neue gibt es dafür nicht mehr, ADR-007): bleibt nutzbar,
  // der Schalter ist gesperrt, mit Erklärung
  const free = await newPage(browser);
  const freeEmail = `wytboard-e2e-${run}@gmail.com`;
  await createPasswordlessAccount(freeEmail);
  await signIn(free, freeEmail);
  await free.getByLabel("Name des Workspaces").fill(`Frei ${run}`);
  await free.getByRole("button", { name: "Workspace anlegen" }).click();
  await expect(free.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
  await free.getByRole("link", { name: "Mitglieder" }).click();
  await expect(free.getByLabel("Kollegen mit @gmail.com dürfen beitreten")).toBeDisabled();
  await expect(free.getByText("Mit einer Adresse von gmail.com geht das nicht")).toBeVisible();
  await free.context().close();
});
