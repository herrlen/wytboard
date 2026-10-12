import { expect, test, type Browser, type Page } from "@playwright/test";
import type { Shape } from "@wytboard/canvas";
import { signIn, uniqueEmail } from "./helpers/auth";
import { createBoard, openNewBoard, shapes, toPage, waitForEditor } from "./helpers/board";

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

async function waitLive(page: Page) {
  await expect(page.locator("[data-connection]")).toHaveAttribute("data-connection", "connected", {
    timeout: 15_000,
  });
}

async function createLink(page: Page, role: "Ansehen" | "Bearbeiten"): Promise<string> {
  const dialog = page.getByRole("dialog", { name: "Board teilen" });
  if (!(await dialog.isVisible())) await page.getByRole("button", { name: "Teilen" }).click();
  await dialog.getByLabel("Rolle für neuen Link").selectOption({ label: role });
  await dialog.getByRole("button", { name: "Link erstellen" }).click();
  const input = dialog.getByLabel(`Link „${role}“`).first();
  await expect(input).toBeVisible();
  const url = await input.inputValue();
  await page.keyboard.press("Escape");
  return url;
}

async function openAsGuest(browser: Browser, url: string, name: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(url);
  await page.getByLabel("Wie sollen dich die anderen sehen?").fill(name);
  await page.getByRole("button", { name: "Board öffnen" }).click();
  await waitForEditor(page);
  await waitLive(page);
  return page;
}

const FLOW = `flowchart TD
  A[Idee] --> B{Machbar?}
  B -->|ja| C[Umsetzen]
  B -->|nein| D[Verwerfen]
  C -.-> E((Fertig))`;

test("Done Sprint 4: Retro-Vorlage ausfüllen, Mindmap und Flowchart erstellen – live beim Gast", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  await signIn(page, uniqueEmail("s4b"));
  await page.getByLabel("Dein Name").fill("Len");
  await page.getByLabel("Name des Workspaces").fill(`S4b ${Date.now().toString(36)}`);
  await page.getByRole("button", { name: "Workspace anlegen" }).click();
  await createBoard(page, "Retro und Planung", "retro");
  await waitForEditor(page);
  await waitLive(page);

  // Gast mit Ansehen-Link schaut live zu – und sieht keinen Import
  const viewUrl = await createLink(page, "Ansehen");
  const guest = await openAsGuest(browser, viewUrl, "Gast");
  await expect(guest.getByRole("button", { name: "Importieren" })).toHaveCount(0);

  // Retro ausfüllen: Beispiel-Sticky im ersten Frame überschreiben
  const all = await shapes(page);
  const good = all.find((s): s is Frame => s.type === "frame" && s.name === "Was lief gut?")!;
  const example = all.find((s) => s.type === "sticky" && s.parentId === good.id)!;
  await page.evaluate((id) => window.__wytboard!.zoomToShape(id), good.id);
  const c = await toPage(page, example.x + example.w / 2, example.y + example.h / 2);
  await page.mouse.dblclick(c.x, c.y);
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Tolle Demo");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");

  // Mindmap neben der Retro
  await page.evaluate(() => window.__wytboard!.setCamera({ x: 4000, y: 0, z: 1 }));
  const box = (await page.getByTestId("board-canvas").boundingBox())!;
  await page.keyboard.press("m");
  await page.mouse.click(box.x + 300, box.y + box.height / 2);
  await page.keyboard.type("Nächster Sprint");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Ziele");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Risiken");
  await page.keyboard.press("Escape");

  // Flowchart über den Import-Dialog
  await page.keyboard.press("Escape");
  await page.evaluate(() => window.__wytboard!.setCamera({ x: 8000, y: 0, z: 1 }));
  await page.getByRole("button", { name: "Importieren" }).click();
  await page.getByLabel("Mermaid-Text").fill(FLOW);
  await page
    .getByRole("dialog", { name: "Mermaid importieren" })
    .getByRole("button", { name: "Einfügen", exact: true })
    .click();
  await expect(page.getByText("Mermaid-Diagramm eingefügt.")).toBeVisible();

  const check = async (p: Page) => {
    const list = await shapes(p);
    const texts = list.flatMap((s) => ("text" in s && s.text ? [s.text] : []));
    const labels = list.flatMap((s) => (s.type === "connector" && s.label ? [s.label] : []));
    return {
      retro: texts.includes("Tolle Demo"),
      mind: list.filter((s) => s.type === "rect" && s.mind).length,
      diamond: list.filter((s) => s.type === "diamond").map((s) => ("text" in s ? s.text : "")),
      labels: labels.sort(),
    };
  };
  const expected = { retro: true, mind: 3, diamond: ["Machbar?"], labels: ["ja", "nein"] };
  await expect.poll(() => check(page)).toEqual(expected);
  await expect.poll(() => check(guest), { timeout: 15_000 }).toEqual(expected);
  await shot(page, "flowchart");
  await guest.evaluate(() => window.__wytboard!.zoomToFit());
  await shot(guest, "gast");
});

test("Mermaid: Fehler mit Zeile, Sequenzdiagramm per Strg+V", async ({ page }) => {
  await openNewBoard(page, "Mermaid");
  await page.getByRole("button", { name: "Importieren" }).click();
  await page.getByLabel("Mermaid-Text").fill("flowchart TD\n  A --> B\n  C[kaputt --> D");
  await page
    .getByRole("dialog", { name: "Mermaid importieren" })
    .getByRole("button", { name: "Einfügen", exact: true })
    .click();
  await expect(
    page.getByRole("dialog", { name: "Mermaid importieren" }).getByRole("alert"),
  ).toHaveText("Zeile 3: Diese Zeile verstehen wir nicht.");
  await page
    .getByRole("dialog", { name: "Mermaid importieren" })
    .getByRole("button", { name: "Schließen" })
    .click();

  // Einfügen aus der Zwischenablage (Text, kein wytboard-JSON)
  await page.evaluate((text) => {
    const data = new DataTransfer();
    data.setData("text/plain", text);
    document.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data }));
  }, "sequenceDiagram\n  Alice->>Bob: Hallo\n  Bob-->>Alice: Hi\n  Note over Alice,Bob: Begrüßung");
  await expect
    .poll(async () => (await shapes(page)).filter((s) => s.type === "connector").length)
    .toBe(4);
  const list = await shapes(page);
  expect(list.filter((s) => s.type === "rect").map((s) => ("text" in s ? s.text : ""))).toEqual(
    expect.arrayContaining(["Alice", "Bob", "Begrüßung"]),
  );
  await page.evaluate(() => window.__wytboard!.zoomToFit());
  await shot(page, "sequence");
});
