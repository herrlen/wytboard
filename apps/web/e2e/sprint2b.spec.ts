import path from "node:path";
import { expect, test } from "@playwright/test";
import type { ConnectorShape, Shape } from "@wytboard/canvas";
import { APP_URL } from "../playwright.config";
import { INVITE_LINK, linkFromMail, signIn, uniqueEmail } from "./helpers/auth";
import { drag, openNewBoard, shapes, toPage, waitForEditor, waitSaved } from "./helpers/board";

const fixture = (name: string) => path.join(import.meta.dirname, "fixtures", name);
const byType = (all: Shape[], type: Shape["type"]) => all.filter((s) => s.type === type);

test("Done Sprint 2b: Stickies, Text, Pfeile, Freihand, Bild – nach dem Neuladen alles da", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const boardUrl = await openNewBoard(page, "Workshop");
  const box = (await page.getByTestId("board-canvas").boundingBox())!;
  const at = (x: number, y: number) => ({ x: box.x + x, y: box.y + y });

  // Sticky: N, klicken, schreiben
  await page.keyboard.press("n");
  await page.mouse.click(at(300, 180).x, at(300, 180).y);
  await page.keyboard.type("Hallo Sticky");
  await page.keyboard.press("Escape");

  // Text: T, klicken, schreiben
  await page.keyboard.press("t");
  await page.mouse.click(at(560, 100).x, at(560, 100).y);
  await page.keyboard.type("Überschrift");
  await page.keyboard.press("Escape");

  // Zwei Rechtecke und ein Pfeil dazwischen
  await page.keyboard.press("r");
  await drag(page, at(250, 380), at(370, 460));
  await page.keyboard.press("r");
  await drag(page, at(650, 380), at(770, 460));
  await page.keyboard.press("l");
  await drag(page, at(310, 420), at(710, 420));

  let all = await shapes(page);
  const [r1, r2] = byType(all, "rect");
  const arrow = byType(all, "connector")[0] as ConnectorShape;
  expect(arrow.start).toMatchObject({ shapeId: r1!.id });
  expect(arrow.end).toMatchObject({ shapeId: r2!.id });

  // Zielform verschieben – der Pfeil wandert mit
  const boundsBefore = await page.evaluate(
    (id) => window.__wytboard!.board.store.bounds(id)!,
    arrow.id,
  );
  await page.keyboard.press("v");
  const c2 = await toPage(page, r2!.x + r2!.w / 2, r2!.y + r2!.h / 2);
  await drag(page, c2, { x: c2.x, y: c2.y + 120 });
  const boundsAfter = await page.evaluate(
    (id) => window.__wytboard!.board.store.bounds(id)!,
    arrow.id,
  );
  expect(boundsAfter.maxY).toBeGreaterThan(boundsBefore.maxY + 50);

  // Freihand
  await page.keyboard.press("p");
  await page.mouse.move(at(150, 560).x, at(150, 560).y);
  await page.mouse.down();
  for (let i = 1; i <= 20; i++)
    await page.mouse.move(
      at(150 + i * 12, 560 + Math.sin(i / 2) * 20).x,
      at(0, 560 + Math.sin(i / 2) * 20).y,
    );
  await page.mouse.up();
  await page.keyboard.press("v");

  // Bild über den Toolbar-Knopf
  await page.getByTestId("image-input").setInputFiles(fixture("sample.png"));
  await expect.poll(async () => byType(await shapes(page), "image").length).toBe(1);

  // Ein getarntes SVG wird abgewiesen
  await page.getByTestId("image-input").setInputFiles(fixture("fake.png"));
  await expect(
    page.getByText("Dieses Format wird nicht unterstützt", { exact: false }),
  ).toBeVisible();

  all = await shapes(page);
  expect(byType(all, "sticky")[0]).toMatchObject({ text: "Hallo Sticky" });
  expect(byType(all, "text")[0]).toMatchObject({ text: "Überschrift" });
  expect(byType(all, "draw")).toHaveLength(1);
  const before = all.map((s) => `${s.type}:${s.id}`).sort();

  // Speichern abwarten, neu laden: alles wieder da
  await waitSaved(page);
  await page.reload();
  await waitForEditor(page);
  const after = (await shapes(page)).map((s) => `${s.type}:${s.id}`).sort();
  expect(after).toEqual(before);
  const reloaded = await shapes(page);
  expect(byType(reloaded, "sticky")[0]).toMatchObject({ text: "Hallo Sticky" });
  const imgLoaded = await page.evaluate(async () => {
    const img = window.__wytboard!.board.store.sorted().find((s) => s.type === "image")!;
    const res = await fetch(`/api/assets/${(img as { assetId: string }).assetId}`);
    return {
      status: res.status,
      type: res.headers.get("content-type"),
      nosniff: res.headers.get("x-content-type-options"),
    };
  });
  expect(imgLoaded).toEqual({ status: 200, type: "image/png", nosniff: "nosniff" });

  // Dashboard zeigt das Vorschaubild
  await page.getByRole("link", { name: /Zum Dashboard/ }).click();
  await page.waitForURL(/\/w\//);
  await expect
    .poll(
      async () => {
        await page.reload();
        return page.locator('img[src*="/thumbnail"]').count();
      },
      { timeout: 15_000 },
    )
    .toBe(1);
  void boardUrl;
});

test("Speichern: Gäste und Fremde dürfen nicht schreiben", async ({ browser }) => {
  test.setTimeout(90_000);
  const ownerPage = await (await browser.newContext()).newPage();
  const boardUrl = await openNewBoard(ownerPage, "Geschützt");
  const boardId = new URL(boardUrl).pathname.split("/").pop()!;

  // Gast einladen
  const guest = uniqueEmail("gast");
  const since = new Date(Date.now() - 1000);
  await ownerPage.getByRole("link", { name: /Zum Dashboard/ }).click();
  await ownerPage.waitForURL(/\/w\//);
  await ownerPage.getByRole("link", { name: "Mitglieder" }).click();
  await ownerPage.getByLabel("E-Mail-Adressen").fill(guest);
  await ownerPage.getByLabel("Rolle").selectOption({ label: "Gast" });
  await ownerPage.getByRole("button", { name: "Einladen" }).click();
  const invite = await linkFromMail(guest, INVITE_LINK, since);

  const guestPage = await (await browser.newContext()).newPage();
  await guestPage.goto(invite);
  await guestPage.getByRole("link", { name: "Anmelden" }).click();
  await signIn(guestPage, guest, new URL(invite).pathname);
  await guestPage.getByRole("button", { name: "Workspace beitreten" }).click();
  await expect(guestPage.getByRole("heading", { name: "Alle Boards" })).toBeVisible();

  // Gast sieht das Board nur lesend und darf nicht speichern
  await guestPage.goto(`${APP_URL}/b/${boardId}`);
  await waitForEditor(guestPage);
  await expect(guestPage.getByText("Nur ansehen")).toBeVisible();
  await expect(guestPage.getByRole("button", { name: "Sticky Note" })).toHaveCount(0);
  const guestPut = await guestPage.evaluate(
    (id) =>
      fetch(`/api/boards/${id}/document`, { method: "PUT", body: new Uint8Array([0, 0]) }).then(
        (r) => r.status,
      ),
    boardId,
  );
  expect(guestPut).toBe(403);

  // Nicht angemeldet: 401; fremder Nutzer: 404
  const anonPage = await (await browser.newContext()).newPage();
  await anonPage.goto(`${APP_URL}/login`);
  const anon = await anonPage.evaluate(
    (id) => fetch(`/api/boards/${id}/document`).then((r) => r.status),
    boardId,
  );
  expect(anon).toBe(401);
  const strangerPage = await (await browser.newContext()).newPage();
  await signIn(strangerPage, uniqueEmail("fremd"));
  const strangerGet = await strangerPage.evaluate(
    (id) => fetch(`/api/boards/${id}/document`).then((r) => r.status),
    boardId,
  );
  expect(strangerGet).toBe(404);
});
