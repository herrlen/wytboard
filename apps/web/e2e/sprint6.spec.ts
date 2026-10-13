import { expect, test, type Browser, type Page } from "@playwright/test";
import type { Shape } from "@wytboard/canvas";
import { signIn, uniqueEmail } from "./helpers/auth";
import { createBoard, shapes, waitForEditor } from "./helpers/board";

const SHOTS = process.env.E2E_SCREENSHOTS;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

type Frame = Extract<Shape, { type: "frame" }>;
const frames = async (page: Page) =>
  (await shapes(page)).filter((s): s is Frame => s.type === "frame");

async function newWorkspace(page: Page): Promise<string> {
  await signIn(page, uniqueEmail("ki"));
  await page.getByLabel("Dein Name").fill("Len");
  await page.getByLabel("Name des Workspaces").fill(`KI ${Date.now().toString(36)}`);
  await page.getByRole("button", { name: "Workspace anlegen" }).click();
  await expect(page.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
  return new URL(page.url()).pathname.split("/")[2]!;
}

/** KI-API aus der Seite heraus aufrufen (Cookies der Seite, Host app.localhost). */
const postAi = (page: Page, boardId: string) =>
  page.evaluate(
    (id) =>
      fetch(`/api/boards/${id}/ai`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ type: "board", prompt: "Test", format: "auto" }),
      }).then((r) => r.status),
    boardId,
  );

async function openAsGuest(browser: Browser, url: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(url);
  await page.getByLabel("Wie sollen dich die anderen sehen?").fill("Gast");
  await page.getByRole("button", { name: "Board öffnen" }).click();
  await waitForEditor(page);
  return page;
}

test("Done Sprint 6: Opt-in, „Kampagnen-Roadmap Q1“ erzeugt ein Board, Auswahl clustern", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  const slug = await newWorkspace(page);
  await createBoard(page, "Kampagne");
  await waitForEditor(page);
  const boardUrl = page.url();

  // Ohne Opt-in: das Panel erklärt, wo man die KI einschaltet
  await page.getByRole("button", { name: "KI", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "KI-Assistent" });
  await expect(panel).toContainText("ausgeschaltet");
  // Auch die API lehnt ab
  const id = new URL(boardUrl).pathname.split("/").pop()!;
  expect(await postAi(page, id)).toBe(403);
  await panel.getByRole("link", { name: "In den Workspace-Einstellungen einschalten" }).click();

  // Einstellungen: ohne Schlüssel lässt sich nichts einschalten
  await expect(page).toHaveURL(new RegExp(`/w/${slug}/einstellungen`));
  await expect(page.getByLabel("KI in diesem Workspace erlauben")).toBeDisabled();
  // Ungültige Form wird abgelehnt
  await page.getByLabel("Schlüssel eintragen").fill("kein-schluessel");
  await page.getByRole("button", { name: "Schlüssel speichern" }).click();
  await expect(
    page.getByText("Anthropic hat diesen Schlüssel nicht angenommen.", { exact: false }),
  ).toBeVisible();
  // Eigener Anthropic-Schlüssel des Workspaces (im Test nicht bei Anthropic geprüft)
  const key = "sk-ant-api03-testschluessel-0123456789abcdWXYZ";
  await page.getByLabel("Schlüssel eintragen").fill(key);
  await page.getByRole("button", { name: "Schlüssel speichern" }).click();
  await expect(page.getByText("Schlüssel geprüft und gespeichert.")).toBeVisible();
  await expect(page.getByText("Hinterlegt: sk-ant-…WXYZ")).toBeVisible();
  // Der Schlüssel steht nirgends im Klartext auf der Seite
  expect(await page.content()).not.toContain(key);
  await page.getByLabel("KI in diesem Workspace erlauben").check();
  await page.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(page.getByText("Einstellungen gespeichert.")).toBeVisible();
  await expect(page.getByText(/Eingeschaltet am/)).toBeVisible();
  await shot(page, "ki-einstellungen");

  // Board: Roadmap per Prompt
  await page.goto(boardUrl);
  await waitForEditor(page);
  await page.getByRole("button", { name: "KI", exact: true }).click();
  await panel.getByRole("button", { name: "Erstelle eine Kampagnen-Roadmap Q1" }).click();
  await expect(panel.getByLabel("Was soll entstehen?")).toHaveValue(
    "Erstelle eine Kampagnen-Roadmap Q1",
  );
  await panel.getByRole("button", { name: "Board erzeugen" }).click();
  await expect
    .poll(async () => (await frames(page)).map((f) => f.name))
    .toEqual(["Januar", "Februar", "März"]);
  const texts = (await shapes(page)).flatMap((s) => ("text" in s ? [s.text] : []));
  expect(texts).toEqual(expect.arrayContaining(["Kampagnen-Roadmap Q1", "Budget festlegen"]));
  await expect(panel).toContainText("Diesen Monat: 1 KI-Aktionen");
  await shot(page, "ki-roadmap");

  // Rückgängig nimmt das ganze Board in einem Schritt zurück
  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await shapes(page)).length).toBe(0);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect.poll(async () => (await frames(page)).length).toBe(3);

  // Auswahl clustern: alle Stickies auswählen, KI ordnet sie in benannte Frames
  const stickyIds = (await shapes(page)).filter((s) => s.type === "sticky").map((s) => s.id);
  await page.evaluate((ids) => window.__wytboard!.board.select(ids), stickyIds);
  await expect(panel).toContainText(`${stickyIds.length} Formen mit Text ausgewählt.`);
  await panel.getByRole("button", { name: "Clustern" }).click();
  await expect
    .poll(async () => (await frames(page)).map((f) => f.name))
    .toEqual(expect.arrayContaining(["Gruppe A", "Gruppe B"]));
  const groupA = (await frames(page)).find((f) => f.name === "Gruppe A")!;
  const inA = (await shapes(page)).filter((s) => s.parentId === groupA.id);
  expect(inA.length).toBeGreaterThan(0);

  // Zusammenfassen legt rechts daneben einen Frame mit Text an
  await page.evaluate((ids) => window.__wytboard!.board.select(ids), stickyIds);
  await panel.getByRole("button", { name: "Zusammenfassen" }).click();
  await expect
    .poll(async () => (await frames(page)).some((f) => f.name === "Zusammenfassung"))
    .toBe(true);
  await page.evaluate(() => window.__wytboard!.zoomToFit());
  await shot(page, "ki-cluster");

  // Gast mit Ansehen-Link sieht keine KI und darf die API nicht nutzen
  await page.getByRole("button", { name: "Teilen" }).click();
  const dialog = page.getByRole("dialog", { name: "Board teilen" });
  await dialog.getByLabel("Rolle für neuen Link").selectOption({ label: "Bearbeiten" });
  await dialog.getByRole("button", { name: "Link erstellen" }).click();
  const link = await dialog.getByLabel("Link „Bearbeiten“").first().inputValue();
  const guest = await openAsGuest(browser, link);
  await expect(guest.getByRole("button", { name: "KI", exact: true })).toHaveCount(0);
  expect([401, 404]).toContain(await postAi(guest, id));
});
