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

type Frame = Extract<Shape, { type: "frame" }>;
type Sticky = Extract<Shape, { type: "sticky" }>;

test("Kanban: Werkzeug K, „+ Karte“, Tab, Karte in andere Spalte ziehen, Spalte anfügen", async ({
  page,
}) => {
  await openNewBoard(page, "Kanban");
  const box = (await page.getByTestId("board-canvas").boundingBox())!;
  await page.keyboard.press("k");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

  const kanban = async () =>
    (await shapes(page)).find((s): s is Frame => s.type === "frame" && !!s.kanban)!;
  const cards = async () => (await shapes(page)).filter((s): s is Sticky => s.type === "sticky");
  await expect
    .poll(async () => (await kanban())?.kanban?.columns.map((c) => c.name))
    .toEqual(["To Do", "In Arbeit", "Erledigt"]);
  const k = await kanban();
  const [todo, , done] = k.kanban!.columns;

  // „+ Karte“ unten in der ersten Spalte
  await page.keyboard.press("Escape");
  const footer = await toPage(page, k.x + 60, k.y + k.h - 20);
  await page.mouse.click(footer.x, footer.y);
  await page.keyboard.type("Login bauen");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Tests schreiben");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await cards()).length).toBe(2);
  let all = await cards();
  const login = all.find((c) => c.text === "Login bauen")!;
  const tests = all.find((c) => c.text === "Tests schreiben")!;
  expect(login).toMatchObject({ parentId: k.id, column: todo!.id });
  expect(tests.column).toBe(todo!.id);
  expect(tests.y).toBeGreaterThan(login.y);

  // Karte nach „Erledigt“ ziehen
  await page.keyboard.press("Escape");
  const from = await toPage(page, login.x + login.w / 2, login.y + login.h / 2);
  const to = await toPage(page, k.x + 2 * 280 + 140, k.y + 120);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(async () => (await cards()).find((c) => c.id === login.id)?.column)
    .toBe(done!.id);
  all = await cards();
  // Die Lücke in „To Do“ schließt sich
  expect(all.find((c) => c.id === tests.id)!.y).toBe(login.y);

  // Spalte über die Kontextleiste anfügen und direkt benennen
  const title = await toPage(page, k.x + 20, k.y - 8);
  await page.mouse.click(title.x, title.y);
  await page.getByRole("button", { name: "Spalte", exact: true }).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Review");
  await page.keyboard.press("Enter");
  await expect
    .poll(async () => (await kanban()).kanban!.columns.map((c) => c.name))
    .toEqual(["To Do", "In Arbeit", "Erledigt", "Review"]);
  await shot(page, "kanban");
});
