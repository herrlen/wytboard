import { expect, test, type Page } from "@playwright/test";
import { APP_URL, MARKETING_URL } from "../playwright.config";
import { openNewBoard, waitForEditor } from "./helpers/board";

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.describe("Sprache (DE | EN)", () => {
  test("Marketing: Deutsch als Vorgabe, Umschalten per Tastatur, Wahl bleibt erhalten", async ({
    page,
  }) => {
    await page.goto(MARKETING_URL);
    await expect(page.locator("html")).toHaveAttribute("lang", "de");
    const switcher = page.getByRole("group", { name: "Sprache" });
    await expect(switcher.getByRole("button", { name: "Deutsch" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await switcher.getByRole("button", { name: "English" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("get things done");
    await expect(
      page.getByRole("group", { name: "Language" }).getByRole("button", { name: "English" }),
    ).toHaveAttribute("aria-pressed", "true");

    // Nächste Seite: Cookie gilt weiter, Vorlagen heißen englisch
    await page.goto(`${MARKETING_URL}/vorlagen/retro`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Retrospective – free template",
    );

    // Rechtstexte bleiben deutsch, mit englischem Hinweis
    await page.goto(`${MARKETING_URL}/impressum`);
    await expect(page.getByText("Only the German version is legally binding.")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: "Impressum" })).toBeVisible();

    // Zurück auf Deutsch
    await page.getByRole("button", { name: "Deutsch" }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "de");
    await expect(page.getByText("Only the German version is legally binding.")).toHaveCount(0);
  });

  test("Ohne JavaScript schaltet das Formular die Sprache um", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(MARKETING_URL);
    await page.getByRole("button", { name: "English" }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await context.close();
  });

  test("Mobil auf Englisch: kein horizontales Scrollen", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
    const page = await context.newPage();
    await page.goto(MARKETING_URL);
    await page.getByRole("button", { name: "English" }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    expect(await noHorizontalScroll(page)).toBe(true);
    await context.close();
  });

  test("App: Anmeldeseite auf Englisch", async ({ page }) => {
    await page.goto(`${APP_URL}/login`);
    await expect(page.getByRole("heading", { level: 1, name: "Anmelden" })).toBeVisible();
    await page.getByRole("button", { name: "English" }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Sign in with a link, no password" }),
    ).toBeVisible();
  });

  test("App: Dashboard, Vorlagen-Picker und Board-Editor auf Englisch", async ({ page }) => {
    const boardUrl = await openNewBoard(page, "Sprachtest");
    await page.getByRole("link", { name: "← Zum Dashboard" }).click();
    await page
      .getByRole("group", { name: "Sprache" })
      .getByRole("button", { name: "English" })
      .click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("link", { name: "Trash" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();

    await page.getByRole("button", { name: "+ New board" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Retrospective", { exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();

    await page.goto(boardUrl);
    await waitForEditor(page);
    await expect(page.getByRole("toolbar", { name: "Tools" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Share" })).toBeVisible();
  });
});
