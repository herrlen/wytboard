import { expect, test, type Page } from "@playwright/test";
import { MARKETING_URL } from "../playwright.config";

const SHOTS = process.env.E2E_SCREENSHOTS;
const shot = async (page: Page, name: string, fullPage = false) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
};

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.describe("Startseite", () => {
  test("Desktop hell: Hero, Abschnitte, Animation läuft im Bild", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(MARKETING_URL);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("lieber machen als meeten");
    await expect(page.getByRole("link", { name: "Kostenlos starten" }).first()).toBeVisible();
    for (const title of [
      "So funktioniert’s",
      "Für jede Art von Teamarbeit",
      "Alles, was ein Board braucht",
      "Häufige Fragen",
    ])
      await expect(page.getByRole("heading", { level: 2, name: title })).toBeVisible();
    // Die Hero-Szene startet im Bild
    await expect(page.locator('[data-play="true"]').first()).toBeAttached();
    await page.waitForTimeout(6000);
    await shot(page, "start-1440-hell");
    await shot(page, "start-1440-hell-ganz", true);
  });

  test("Mobil dunkel: gestapelt, kein horizontales Scrollen", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 375, height: 812 },
      colorScheme: "dark",
    });
    const page = await context.newPage();
    await page.goto(MARKETING_URL);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
    await page.waitForTimeout(5000);
    await shot(page, "start-375-dunkel");
    await shot(page, "start-375-dunkel-ganz", true);
    await context.close();
  });

  test("Reduzierte Bewegung und ohne JavaScript: Endzustand sichtbar, nichts animiert", async ({
    browser,
  }) => {
    const reduced = await browser.newContext({ reducedMotion: "reduce" });
    const page = await reduced.newPage();
    await page.goto(MARKETING_URL);
    const sticky = page.locator(".wb-sticky").first();
    await expect(sticky).toHaveCSS("opacity", "1");
    expect(await sticky.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
    await reduced.close();

    const noJs = await browser.newContext({ javaScriptEnabled: false });
    const plain = await noJs.newPage();
    await plain.goto(MARKETING_URL);
    await expect(plain.locator(".wb-sticky").first()).toHaveCSS("opacity", "1");
    // Ohne JS stehen alle Einsatzbereiche untereinander
    for (const name of ["Brainstorming", "Roadmap & Planung", "Diagramme", "Workshops"])
      await expect(
        plain.locator("#einsatz").getByRole("heading", { level: 3, name }),
      ).toBeVisible();
    await noJs.close();
  });

  test("Einsatzbereiche als Tabs mit Pfeiltasten", async ({ page }) => {
    await page.goto(MARKETING_URL);
    const tabs = page.getByRole("tablist", { name: "Einsatzbereiche" });
    await tabs.getByRole("tab", { name: "Brainstorming" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(tabs.getByRole("tab", { name: "Roadmap & Planung" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByRole("tabpanel")).toContainText("Kanban-Boards mit Spalten und Karten");
  });
});
