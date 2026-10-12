import { expect, type Page } from "@playwright/test";
import type { Shape } from "@wytboard/canvas";
import { signIn, uniqueEmail } from "./auth";

/** Neuer Nutzer mit Workspace und einem Board; landet auf der Board-Seite. */
export async function openNewBoard(page: Page, title = "Canvas"): Promise<string> {
  await signIn(page, uniqueEmail("canvas"));
  await page.getByLabel("Dein Name").fill("Canvas-Test");
  await page.getByLabel("Name des Workspaces").fill(`Canvas ${Date.now().toString(36)}`);
  await page.getByRole("button", { name: "Workspace anlegen" }).click();
  await createBoard(page, title);
  await waitForEditor(page);
  return page.url();
}

/**
 * Board im Dashboard anlegen: Titel eintippen, „+ Neues Board“ öffnet den Vorlagen-Picker,
 * dort optional eine Startvorlage wählen und „Board erstellen“.
 */
export async function createBoard(page: Page, title: string, template?: string): Promise<void> {
  await page.getByLabel("Neues Board").fill(title);
  await page.getByRole("button", { name: "+ Neues Board" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  if (template) await dialog.locator(`[data-template="${template}"]`).click();
  await dialog.getByRole("button", { name: "Board erstellen" }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
}

export async function waitForEditor(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__wytboard !== undefined);
}

/** Formen in Zeichenreihenfolge, über den Test-Hook der Board-Seite. */
export function shapes(page: Page): Promise<Shape[]> {
  return page.evaluate(() => [...window.__wytboard!.board.store.sorted()]);
}

export function selection(page: Page): Promise<string[]> {
  return page.evaluate(() => [...window.__wytboard!.board.getSelection()]);
}

/** Bildschirmposition (Seite) eines Weltpunkts. */
export async function toPage(page: Page, x: number, y: number) {
  const box = await page.getByTestId("board-canvas").boundingBox();
  if (!box) throw new Error("Canvas nicht sichtbar");
  const p = await page.evaluate(
    ([wx, wy]) => window.__wytboard!.worldToScreen({ x: wx!, y: wy! }),
    [x, y],
  );
  return { x: box.x + p.x, y: box.y + p.y };
}

export async function drag(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 });
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
}

/** Wartet, bis alle Änderungen gespeichert sind. */
export async function waitSaved(page: Page): Promise<void> {
  await expect(page.locator("[data-save-status]")).toHaveAttribute("data-save-status", "saved", {
    timeout: 15_000,
  });
}
