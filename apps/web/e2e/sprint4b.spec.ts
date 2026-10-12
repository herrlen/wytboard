import { expect, test, type Page } from "@playwright/test";
import type { Shape } from "@wytboard/canvas";
import { openNewBoard, shapes, toPage } from "./helpers/board";

const SHOTS = process.env.E2E_SCREENSHOTS;

type Geo = Extract<Shape, { type: "rect" | "ellipse" | "diamond" }>;
const mindNodes = async (page: Page) =>
  (await shapes(page)).filter((s): s is Geo & { mind: NonNullable<Geo["mind"]> } =>
    Boolean((s as Geo).mind),
  );

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

test("Mindmap: Werkzeug M, Tab = Ast, Enter = Geschwister, Auto-Layout", async ({ page }) => {
  await openNewBoard(page, "Mindmap");
  const box = (await page.getByTestId("board-canvas").boundingBox())!;

  await page.keyboard.press("m");
  await page.mouse.click(box.x + box.width / 2 - 200, box.y + box.height / 2);
  await page.keyboard.type("Produktidee");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Zielgruppe");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Preis");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Abo");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Einmalkauf");
  await page.keyboard.press("Escape");

  await expect.poll(async () => (await mindNodes(page)).length).toBe(5);
  const nodes = await mindNodes(page);
  const byText = (t: string) => nodes.find((n) => n.text === t)!;
  const root = byText("Produktidee");
  expect(root.mind.parent).toBeNull();
  expect(byText("Zielgruppe").mind.parent).toBe(root.id);
  expect(byText("Preis").mind.parent).toBe(root.id);
  expect(byText("Abo").mind.parent).toBe(byText("Preis").id);
  expect(byText("Einmalkauf").mind.parent).toBe(byText("Preis").id);
  // Layout: Äste rechts der Wurzel, Kinder eine Spalte weiter, Geschwister untereinander
  expect(byText("Zielgruppe").x).toBeGreaterThan(root.x + root.w);
  expect(byText("Abo").x).toBeGreaterThan(byText("Preis").x + byText("Preis").w);
  expect(byText("Einmalkauf").y).toBeGreaterThan(byText("Abo").y);

  // Ausgewählter Knoten: Tab ohne Schreibmodus legt ebenfalls ein Kind an
  const z = byText("Zielgruppe");
  await page.keyboard.press("Escape"); // Auswahl aufheben – sonst liegt die Kontextleiste im Weg
  const at = await toPage(page, z.x + z.w / 2, z.y + z.h / 2);
  await page.mouse.click(at.x, at.y);
  await page.keyboard.press("Tab");
  await page.keyboard.type("Teams");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await mindNodes(page)).length).toBe(6);
  const teams = (await mindNodes(page)).find((n) => n.text === "Teams")!;
  expect(teams.mind.parent).toBe(z.id);
  await shot(page, "mindmap");

  // Ein leer verlassener neuer Knoten verschwindet wieder
  await page.keyboard.press("Tab");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await mindNodes(page)).length).toBe(6);
});
