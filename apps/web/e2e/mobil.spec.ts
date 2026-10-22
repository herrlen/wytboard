import { expect, test } from "@playwright/test";
import { openNewBoard } from "./helpers/board";

test("Kopfleiste am Handy: Teilen erreichbar, Seitenleisten im Mehr-Menü", async ({ page }) => {
  await openNewBoard(page, "Handy");
  await page.setViewportSize({ width: 390, height: 844 });

  // Nichts läuft rechts aus dem Bild
  const width = () => page.evaluate(() => document.documentElement.scrollWidth);
  expect(await width()).toBeLessThanOrEqual(390);

  // Seitenleisten stehen nicht mehr in der Leiste, sondern im Mehr-Menü
  await expect(page.getByRole("button", { name: "Kommentare" })).toBeHidden();
  await page.getByRole("button", { name: "Mehr" }).click();
  await page.getByRole("button", { name: "Kommentare" }).click();
  await expect(page.getByRole("complementary", { name: "Kommentare" })).toBeVisible();

  // Menüs aus dem Mehr-Menü öffnen sich wie am Desktop
  await page.getByRole("button", { name: "Mehr" }).click();
  await expect(page.getByRole("button", { name: "Kommentare", pressed: true })).toBeVisible();
  await page.getByRole("button", { name: "Exportieren" }).click();
  const exportDialog = page.getByRole("dialog", { name: "Board exportieren" });
  await expect(exportDialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(exportDialog).toBeHidden();

  // Teilen bleibt direkt sichtbar, der Dialog passt in die Breite
  await page.getByRole("button", { name: "Teilen" }).click();
  const dialog = page.getByRole("dialog", { name: "Board teilen" });
  await expect(dialog).toBeVisible();
  const box = (await dialog.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(await width()).toBeLessThanOrEqual(390);
});
