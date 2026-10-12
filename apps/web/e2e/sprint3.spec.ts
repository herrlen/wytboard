import { expect, test, type Browser, type Page } from "@playwright/test";
import { APP_URL } from "../playwright.config";
import { INVITE_LINK, linkFromMail, signIn, uniqueEmail } from "./helpers/auth";
import { drag, openNewBoard, shapes, waitForEditor } from "./helpers/board";

async function waitLive(page: Page) {
  await expect(page.locator("[data-connection]")).toHaveAttribute("data-connection", "connected", {
    timeout: 15_000,
  });
}

/** Share-Link mit Rolle über den Teilen-Dialog erstellen und die URL zurückgeben. */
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

const count = (page: Page) => shapes(page).then((s) => s.length);

test("Done Sprint 3: zwei Browser bearbeiten gleichzeitig, Link-Gast sieht live mit", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  await openNewBoard(page, "Live-Workshop");
  await waitLive(page);

  const editUrl = await createLink(page, "Bearbeiten");
  const viewUrl = await createLink(page, "Ansehen");
  await page.getByRole("button", { name: "Schließen" }).click();

  // Zweiter Browser: Gast mit Bearbeiten-Link
  const bea = await openAsGuest(browser, editUrl, "Bea");
  // Dritter Browser: Gast mit Ansehen-Link
  const vio = await openAsGuest(browser, viewUrl, "Vio");

  const box = (await page.getByTestId("board-canvas").boundingBox())!;
  const at = (x: number, y: number) => ({ x: box.x + x, y: box.y + y });

  // A zeichnet → B und der Gast sehen es live
  await page.keyboard.press("r");
  await drag(page, at(250, 200), at(400, 300));
  await expect.poll(() => count(bea)).toBe(1);
  await expect.poll(() => count(vio)).toBe(1);

  // B zeichnet → A sieht es
  const boxB = (await bea.getByTestId("board-canvas").boundingBox())!;
  await bea.keyboard.press("o");
  await drag(bea, { x: boxB.x + 500, y: boxB.y + 220 }, { x: boxB.x + 640, y: boxB.y + 320 });
  await expect.poll(() => count(page)).toBe(2);
  await expect.poll(() => count(vio)).toBe(2);

  // Avatare der anderen in der Topbar, Cursor von B kommt bei A an
  await expect(page.getByRole("button", { name: "Bea folgen" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Vio folgen" })).toBeVisible();
  await bea.mouse.move(boxB.x + 300, boxB.y + 400);
  await bea.mouse.move(boxB.x + 320, boxB.y + 410);
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...window.__wytboardSync!.awareness.getStates().values()].some(
          (s) =>
            (s as { user?: { name: string }; cursor?: unknown }).user?.name === "Bea" &&
            !!(s as { cursor?: unknown }).cursor,
        ),
      ),
    )
    .toBe(true);

  // Der Gast mit Ansehen-Link hat keine Werkzeuge – und auch eine manipulierte Änderung kommt nicht an
  await expect(vio.getByText("Nur ansehen")).toBeVisible();
  await expect(vio.getByRole("button", { name: "Rechteck" })).toHaveCount(0);
  await vio.evaluate(() => {
    const store = window.__wytboard!.board.store;
    const src = store.sorted()[0]!;
    store.transact(() => store.put({ ...src, id: "eingeschmuggelt", x: src.x + 500 }));
  });
  await page.waitForTimeout(1500);
  expect((await shapes(page)).some((s) => s.id === "eingeschmuggelt")).toBe(false);

  // Verbindungsabbruch bei B: B verbindet selbst neu und bekommt verpasste Änderungen
  await bea.evaluate(() => window.__wytboardSync!.dropConnection());
  await page.keyboard.press("r");
  await drag(page, at(250, 420), at(380, 500));
  await expect.poll(() => count(bea), { timeout: 20_000 }).toBe(3);
  await waitLive(bea);

  // Der Sync-Server speichert (gedrosselt): nach dem Neuladen ist alles da
  await page.waitForTimeout(6000);
  await page.reload();
  await waitForEditor(page);
  await expect.poll(() => count(page)).toBe(3);
});

test("Teilen: widerrufene Links und Board-Rolle eines Mitglieds", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await openNewBoard(page, "Rollen");
  const viewUrl = await createLink(page, "Ansehen");
  // Widerrufen → Link öffnet nicht mehr
  await page.getByRole("button", { name: "Widerrufen" }).click();
  await expect(page.getByText("Noch keine Links.")).toBeVisible();
  const stranger = await (await browser.newContext()).newPage();
  await stranger.goto(viewUrl);
  await expect(stranger.getByText("Dieser Link ist ungültig oder wurde widerrufen.")).toBeVisible();
  // Manipuliertes Token wird abgewiesen, ohne die Datenbank zu fragen
  await stranger.goto(viewUrl.replace(/.$/, (c) => (c === "A" ? "B" : "A")));
  await expect(stranger.getByText("Dieser Link ist ungültig oder wurde widerrufen.")).toBeVisible();

  // Mitglied einladen und auf diesem Board auf „Ansehen“ setzen
  const boardUrl = page.url();
  const boardId = new URL(boardUrl).pathname.split("/").pop()!;
  const bob = uniqueEmail("bob");
  const since = new Date(Date.now() - 1000);
  await page.getByRole("button", { name: "Schließen" }).click();
  await page.getByRole("link", { name: /Zum Dashboard/ }).click();
  await page.waitForURL(/\/w\//);
  await page.getByRole("link", { name: "Mitglieder" }).click();
  await page.getByLabel("E-Mail-Adressen").fill(bob);
  await page.getByRole("button", { name: "Einladen" }).click();
  const invite = await linkFromMail(bob, INVITE_LINK, since);
  const bobPage = await (await browser.newContext()).newPage();
  await bobPage.goto(invite);
  await bobPage.getByRole("link", { name: "Anmelden" }).click();
  await signIn(bobPage, bob, new URL(invite).pathname);
  await bobPage.getByRole("button", { name: "Workspace beitreten" }).click();
  await expect(bobPage.getByRole("heading", { name: "Alle Boards" })).toBeVisible();

  await page.goto(boardUrl);
  await waitForEditor(page);
  await page.getByRole("button", { name: "Teilen" }).click();
  const roleSelect = page.getByLabel(/^Rolle von /);
  await expect(roleSelect).toHaveCount(1);
  await roleSelect.selectOption({ label: "Ansehen" });
  await expect(roleSelect).toHaveValue("viewer");

  await bobPage.goto(`${APP_URL}/b/${boardId}`);
  await waitForEditor(bobPage);
  await expect(bobPage.getByText("Nur ansehen")).toBeVisible();
  const put = await bobPage.evaluate(
    (id) =>
      fetch(`/api/boards/${id}/document`, { method: "PUT", body: new Uint8Array([0, 0]) }).then(
        (r) => r.status,
      ),
    boardId,
  );
  expect(put).toBe(403);
});
