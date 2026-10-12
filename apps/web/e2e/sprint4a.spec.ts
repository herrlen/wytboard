import { expect, test, type Page } from "@playwright/test";
import type { Shape, StickyColor } from "@wytboard/canvas";
import { APP_URL } from "../playwright.config";
import { signIn, uniqueEmail } from "./helpers/auth";
import { createBoard, shapes, toPage, waitForEditor } from "./helpers/board";

type Sticky = Extract<Shape, { type: "sticky" }>;
const stickies = async (page: Page) =>
  (await shapes(page)).filter((s): s is Sticky => s.type === "sticky");
const frames = async (page: Page) =>
  (await shapes(page)).filter((s): s is Extract<Shape, { type: "frame" }> => s.type === "frame");

async function newWorkspace(page: Page, name = "Vorlagen-Test"): Promise<string> {
  await signIn(page, uniqueEmail("vorlage"));
  await page.getByLabel("Dein Name").fill(name);
  await page.getByLabel("Name des Workspaces").fill(`Vorlagen ${Date.now().toString(36)}`);
  await page.getByRole("button", { name: "Workspace anlegen" }).click();
  await expect(page.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
  // Der Name aus dem Onboarding gilt sofort (auch in der zwischengespeicherten Sitzung)
  await expect(page.getByRole("banner").getByText(name, { exact: true })).toBeVisible();
  return page.url();
}

/** Speichert sofort (HTTP oder Sync) – wartet, bis der Stand auf dem Server ist. */
async function waitStored(page: Page) {
  await expect(page.locator("[data-save-status]")).toHaveAttribute("data-save-status", "saved", {
    timeout: 15_000,
  });
  // Live speichert der Sync-Server gedrosselt (5 s); beim Verlassen der Seite sichert er sofort
  await page.waitForTimeout(500);
}

test("Done Sprint 4a: Retro-Vorlage wählen, ausfüllen, Nachbar-Sticky per Tab, Frame-Liste", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await newWorkspace(page, "Len");
  await createBoard(page, "Sprint-Retro", "retro");
  await waitForEditor(page);

  // Die Vorlage bringt drei Frames mit Beispiel-Stickies mit
  await expect
    .poll(async () => (await frames(page)).map((f) => f.name))
    .toEqual(["Was lief gut?", "Was können wir verbessern?", "Maßnahmen"]);
  const [good] = await frames(page);
  const example = (await stickies(page)).find((s) => s.parentId === good!.id)!;
  expect(example.color satisfies StickyColor).toBe("green");

  // Ausfüllen: Doppelklick auf das Beispiel-Sticky, Text ersetzen
  await page.evaluate((id) => window.__wytboard!.zoomToShape(id), good!.id);
  const center = await toPage(page, example.x + example.w / 2, example.y + example.h / 2);
  await page.mouse.dblclick(center.x, center.y);
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Schnelles Feedback");

  // Tab legt rechts daneben ein neues Sticky an und öffnet es zum Schreiben
  await page.keyboard.press("Tab");
  await page.keyboard.type("Pairing");
  await page.keyboard.press("Escape");

  await expect
    .poll(async () => (await stickies(page)).map((s) => s.text).sort())
    .toContain("Pairing");
  const all = await stickies(page);
  const filled = all.find((s) => s.text === "Schnelles Feedback")!;
  const neighbor = all.find((s) => s.text === "Pairing")!;
  expect(neighbor.x).toBeGreaterThan(filled.x + filled.w);
  expect(neighbor.y).toBe(filled.y);
  expect(neighbor).toMatchObject({ color: "green", parentId: good!.id });
  // Autor: nur die ID steht im Dokument
  expect(neighbor.authorId).toBeTruthy();
  expect(JSON.stringify(neighbor)).not.toContain("Len");

  // Doppelklick auf eine freie Stelle legt ein Sticky an
  const box = (await page.getByTestId("board-canvas").boundingBox())!;
  const before = (await stickies(page)).length;
  await page.evaluate(() => window.__wytboard!.setCamera({ x: -5000, y: -5000, z: 1 }));
  await page.mouse.dblclick(box.x + 200, box.y + 200);
  await page.keyboard.type("Frei");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await stickies(page)).length).toBe(before + 1);

  // Frame-Liste: zeigt alle Frames in Lesereihenfolge, Klick springt hin
  await page.getByRole("button", { name: "Frames" }).click();
  const list = page.getByRole("complementary", { name: "Frame-Liste" });
  await expect(list.getByRole("listitem")).toHaveText([
    /Was lief gut\?\s*2/,
    /Was können wir verbessern\?/,
    /Maßnahmen/,
  ]);
  await list.getByRole("button", { name: /Maßnahmen/ }).click();
  const [, , actions] = await frames(page);
  expect(await page.evaluate(() => [...window.__wytboard!.board.getSelection()])).toEqual([
    actions!.id,
  ]);
  const view = await page.evaluate(() => window.__wytboard!.viewport());
  expect(view.minX).toBeLessThanOrEqual(actions!.x);
  expect(view.maxX).toBeGreaterThanOrEqual(actions!.x + actions!.w);

  // Nach dem Neuladen ist alles da
  await waitStored(page);
  await page.reload();
  await waitForEditor(page);
  await expect
    .poll(async () => (await stickies(page)).map((s) => s.text))
    .toEqual(expect.arrayContaining(["Schnelles Feedback", "Pairing", "Frei"]));
});

test("Eigene Vorlage: Board als Vorlage speichern und daraus ein neues Board anlegen", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const dashboard = await newWorkspace(page);
  await createBoard(page, "Unser Kickoff", "swot");
  await waitForEditor(page);
  await expect.poll(async () => (await frames(page)).length).toBe(4);

  await page.getByRole("button", { name: "Als Vorlage speichern" }).click();
  await page.getByLabel("Name der Vorlage").fill("Kickoff-Vorlage");
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Vorlage gespeichert" })).toBeVisible();

  // Vorlagen erscheinen nicht als Board im Dashboard, aber im Picker
  await page.goto(dashboard);
  await expect(page.getByRole("link", { name: /Kickoff-Vorlage/ })).toHaveCount(0);
  await page.getByRole("button", { name: "+ Neues Board" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('[data-own-template="Kickoff-Vorlage"]').click();
  await expect(dialog.getByLabel("Titel des neuen Boards")).toHaveValue("Kickoff-Vorlage");
  await dialog.getByLabel("Titel des neuen Boards").fill("Kickoff Q4");
  await dialog.getByRole("button", { name: "Board erstellen" }).click();
  await expect(page.getByRole("heading", { name: "Kickoff Q4" })).toBeVisible();
  await waitForEditor(page);
  await expect
    .poll(async () => (await frames(page)).map((f) => f.name).sort())
    .toEqual(["Chancen (extern)", "Risiken (extern)", "Schwächen (intern)", "Stärken (intern)"]);

  // Vorlagen-Boards lassen sich nicht direkt öffnen (nur kopieren)
  await page.goto(dashboard);
  await page.getByRole("button", { name: "+ Neues Board" }).click();
  const src = await page
    .getByRole("dialog")
    .locator('[data-own-template="Kickoff-Vorlage"] img')
    .getAttribute("src");
  const templateId = /\/api\/boards\/([0-9a-f-]{36})\//.exec(src ?? "")?.[1];
  expect(templateId).toBeTruthy();
  await page.goto(`${APP_URL}/b/${templateId}`);
  await expect(page.getByRole("heading", { name: "Nicht gefunden" })).toBeVisible();
  const statuses = await page.evaluate(async (id) => {
    const get = async (path: string) => (await fetch(`/api/boards/${id}/${path}`)).status;
    return [await get("document"), await get("ticket")];
  }, templateId);
  expect(statuses).toEqual([404, 404]);
});

test("Gäste über Share-Link sehen keinen Vorlagen-Knopf", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await newWorkspace(page);
  await createBoard(page, "Geteilt", "brainstorming");
  await waitForEditor(page);
  await page.getByRole("button", { name: "Teilen" }).click();
  const share = page.getByRole("dialog", { name: "Board teilen" });
  await share.getByLabel("Rolle für neuen Link").selectOption({ label: "Bearbeiten" });
  await share.getByRole("button", { name: "Link erstellen" }).click();
  const url = await share.getByLabel("Link „Bearbeiten“").first().inputValue();

  const guest = await (await browser.newContext()).newPage();
  await guest.goto(url);
  await guest.getByLabel("Wie sollen dich die anderen sehen?").fill("Gina");
  await guest.getByRole("button", { name: "Board öffnen" }).click();
  await waitForEditor(guest);
  await expect(guest.getByRole("button", { name: "Frames" })).toBeVisible();
  await expect(guest.getByRole("button", { name: "Als Vorlage speichern" })).toHaveCount(0);
});
