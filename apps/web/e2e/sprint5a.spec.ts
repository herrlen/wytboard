import { expect, test, type Browser, type Page } from "@playwright/test";
import type { Shape } from "@wytboard/canvas";
import { signIn, uniqueEmail } from "./helpers/auth";
import { createBoard, shapes, toPage, waitForEditor } from "./helpers/board";

type Frame = Extract<Shape, { type: "frame" }>;
type Sticky = Extract<Shape, { type: "sticky" }>;
const frames = async (page: Page) =>
  (await shapes(page)).filter((s): s is Frame => s.type === "frame");
const stickies = async (page: Page) =>
  (await shapes(page)).filter((s): s is Sticky => s.type === "sticky");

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
  return input.inputValue();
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

/** Workshop-Menü öffnen und einen Eintrag wählen */
async function workshop(page: Page, item: string | RegExp) {
  await page.getByRole("button", { name: "Workshop", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Workshop-Werkzeuge" })
    .getByRole("button", { name: item })
    .click();
}

const view = (page: Page) => page.evaluate(() => window.__wytboard!.getView());

test("Done Sprint 5a: sperren, alle holen, Timer, Voting mit Gast, Reaktion, Präsentation", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  await signIn(page, uniqueEmail("workshop"));
  await page.getByLabel("Dein Name").fill("Mo");
  await page.getByLabel("Name des Workspaces").fill(`Workshop ${Date.now().toString(36)}`);
  await page.getByRole("button", { name: "Workspace anlegen" }).click();
  await createBoard(page, "Retro-Workshop", "retro");
  await waitForEditor(page);
  await waitLive(page);
  await expect.poll(async () => (await frames(page)).length).toBe(3);

  const editUrl = await createLink(page, "Bearbeiten");
  const viewUrl = await createLink(page, "Ansehen");
  await page.getByRole("button", { name: "Schließen" }).click();
  const bea = await openAsGuest(browser, editUrl, "Bea");
  const vio = await openAsGuest(browser, viewUrl, "Vio");

  // Ansehen-Gäste moderieren nicht
  await expect(vio.getByRole("button", { name: "Workshop", exact: true })).toHaveCount(0);
  await expect(bea.getByRole("button", { name: "Workshop", exact: true })).toBeVisible();

  // 1. Sperren: Bea (Bearbeiten) kann nichts mehr ändern – auch nicht am Client vorbei
  await workshop(page, "Board sperren");
  await expect(bea.getByTestId("locked")).toBeVisible();
  await expect(bea.getByRole("button", { name: "Rechteck" })).toHaveCount(0);
  await bea.evaluate(() => {
    const store = window.__wytboard!.board.store;
    const src = store.sorted()[0]!;
    store.transact(() => store.put({ ...src, id: "trotz-sperre", x: src.x + 3000 }));
  });
  await page.waitForTimeout(1000);
  expect((await shapes(page)).some((s) => s.id === "trotz-sperre")).toBe(false);
  // Die Sperre bleibt nach dem Neuladen
  await bea.reload();
  await waitForEditor(bea);
  await waitLive(bea);
  await expect(bea.getByTestId("locked")).toBeVisible();

  // 2. Alle zu mir holen: Vio schaut woanders hin und landet bei Mo
  await vio.evaluate(() => window.__wytboard!.setCamera({ x: 9000, y: 9000, z: 0.5 }));
  await workshop(page, "Alle zu mir holen");
  await expect(vio.getByText("Mo hat alle zu sich geholt")).toBeVisible();
  const mine = await view(page);
  await expect
    .poll(async () => {
      const v = await view(vio);
      return Math.abs(v.x - mine.x) + Math.abs(v.y - mine.y) + Math.abs(v.z - mine.z);
    })
    .toBeLessThan(1);

  // 3. Timer: 5 Minuten, bei allen sichtbar
  await workshop(page, "5 Min.");
  await expect(vio.getByRole("timer")).toHaveText(/^(5:00|4:5\d)$/);
  await expect(bea.getByRole("timer")).toBeVisible();
  // Der Countdown läuft lokal weiter
  await expect(vio.getByRole("timer")).toHaveText(/^4:5\d$/, { timeout: 5000 });

  // 4. Voting mit 3 Punkten; Vio (Ansehen) stimmt ab
  await page.getByRole("button", { name: "Workshop", exact: true }).click();
  const menu = page.getByRole("dialog", { name: "Workshop-Werkzeuge" });
  await menu.getByLabel("Punkte pro Person").fill("3");
  await menu.getByRole("button", { name: "Voting starten" }).click();
  await expect(vio.getByTestId("votes-left")).toHaveText("Noch 3 von 3 Punkten");

  const [target, other] = await stickies(vio);
  const center = (s: Sticky) => toPage(vio, s.x + s.w / 2, s.y + s.h / 2);
  await vio.evaluate((id) => window.__wytboard!.zoomToShape(id, { select: false }), target!.id);
  const p = await center(target!);
  await vio.mouse.click(p.x, p.y);
  await vio.mouse.click(p.x, p.y);
  await expect(vio.getByTestId("votes-left")).toHaveText("Noch 1 von 3 Punkten");
  // Alt+Klick nimmt einen Punkt zurück, danach wieder zwei
  await vio.keyboard.down("Alt");
  await vio.mouse.click(p.x, p.y);
  await vio.keyboard.up("Alt");
  await expect(vio.getByTestId("votes-left")).toHaveText("Noch 2 von 3 Punkten");
  await vio.mouse.click(p.x, p.y);
  // Abstimmen wählt nichts aus
  expect(await vio.evaluate(() => window.__wytboard!.board.getSelection().length)).toBe(0);
  // Mo stimmt auch ab (anderes Sticky) – sieht Vios Punkte aber noch nicht
  await page.evaluate((id) => window.__wytboard!.zoomToShape(id, { select: false }), other!.id);
  const q = await toPage(page, other!.x + other!.w / 2, other!.y + other!.h / 2);
  await page.mouse.click(q.x, q.y);
  await expect(page.getByText("2 haben abgestimmt")).toBeVisible();
  await expect(page.getByTestId("voting-results")).toHaveCount(0);

  await page.getByRole("button", { name: "Voting beenden" }).click();
  const results = vio.getByTestId("voting-results");
  await expect(results).toBeVisible();
  await expect(results.getByRole("listitem")).toHaveCount(2);
  await expect(results.getByRole("listitem").first()).toContainText("2 Punkte");
  await expect(results.getByRole("listitem").nth(1)).toContainText("1 Punkt");

  // 5. Reaktion von Vio kommt bei Mo an
  await vio.getByRole("button", { name: "Reaktion 🎉 senden" }).click();
  await expect(page.getByTestId("reaction").first()).toHaveText("🎉");

  // Aufräumen: Ergebnis ausblenden, Timer beenden, Sperre aufheben
  await page.getByRole("button", { name: "Ergebnis ausblenden" }).click();
  await expect(vio.getByTestId("voting-results")).toHaveCount(0);
  await page.getByRole("button", { name: "Timer beenden" }).click();
  await expect(vio.getByRole("timer")).toHaveCount(0);
  await workshop(page, "Sperre aufheben");
  await expect(bea.getByTestId("locked")).toHaveCount(0);
  await expect(bea.getByRole("button", { name: "Rechteck" })).toBeVisible();

  // 6. Frame-Reihenfolge ändern (Alt+↓) und präsentieren
  await page.getByRole("button", { name: "Frames" }).click();
  const list = page.getByRole("complementary", { name: "Frame-Liste" });
  const entries = list.getByTestId("frame-entry");
  await expect(entries).toHaveCount(3);
  const order = (p: Page) => p.evaluate(() => window.__wytboard!.frameEntries().map((f) => f.name));
  const [a, b, c] = await order(page);
  await entries.first().getByRole("button").focus();
  await page.keyboard.press("Alt+ArrowDown");
  await expect.poll(() => order(page)).toEqual([b, a, c]);
  // Reihenfolge steht im Dokument – auch Bea sieht sie
  await expect.poll(() => order(bea)).toEqual([b, a, c]);

  await list.getByRole("button", { name: /Präsentieren/ }).click();
  const deck = page.getByTestId("presentation");
  await expect(deck.getByTestId("slide-number")).toHaveText("1 / 3");
  await expect(page.getByRole("button", { name: "Workshop", exact: true })).toHaveCount(0);
  await expect(vio.getByText("Mo präsentiert")).toBeVisible();
  await vio.getByRole("button", { name: "Mitschauen" }).click();
  await page.keyboard.press("ArrowRight");
  await expect(deck.getByTestId("slide-number")).toHaveText("2 / 3");
  await expect(deck).toContainText(a!);
  // Vio folgt Mos Sicht
  await expect
    .poll(async () => {
      const [a, b] = [await view(page), await view(vio)];
      return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    })
    .toBeLessThan(1);
  await page.keyboard.press("Escape");
  await expect(deck).toHaveCount(0);
  await expect(vio.getByText("Mo präsentiert")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Workshop", exact: true })).toBeVisible();
});
