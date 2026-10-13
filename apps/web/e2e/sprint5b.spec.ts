import { readFile } from "node:fs/promises";
import { expect, test, type Browser, type Page } from "@playwright/test";
import type { Shape } from "@wytboard/canvas";
import { APP_URL } from "../playwright.config";
import { INVITE_LINK, linkFromMail, signIn, uniqueEmail } from "./helpers/auth";
import { createBoard, shapes, toPage, waitForEditor } from "./helpers/board";

type Sticky = Extract<Shape, { type: "sticky" }>;
const stickies = async (page: Page) =>
  (await shapes(page)).filter((s): s is Sticky => s.type === "sticky");

async function waitLive(page: Page) {
  await expect(page.locator("[data-connection]")).toHaveAttribute("data-connection", "connected", {
    timeout: 15_000,
  });
}

async function createLink(
  page: Page,
  role: "Ansehen" | "Kommentieren" | "Bearbeiten",
): Promise<string> {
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

async function newOwner(page: Page, name: string) {
  await signIn(page, uniqueEmail("s5b"));
  await page.getByLabel("Dein Name").fill(name);
  await page.getByLabel("Name des Workspaces").fill(`S5b ${Date.now().toString(36)}`);
  await page.getByRole("button", { name: "Workspace anlegen" }).click();
  await expect(page.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
}

/** Download auslösen und Inhalt lesen */
async function downloaded(page: Page, click: () => Promise<void>): Promise<Buffer> {
  const [download] = await Promise.all([page.waitForEvent("download"), click()]);
  return readFile((await download.path())!);
}

test("Kommentare: Erwähnung per Mail, Gast antwortet live, Ansehen-Gast nur lesend, Auflösen", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  await newOwner(page, "Alice");
  const workspaceUrl = page.url();

  // Bob wird eingeladen und tritt bei
  const bob = uniqueEmail("bob");
  let since = new Date(Date.now() - 1000);
  await page.getByRole("link", { name: "Mitglieder" }).click();
  await page.getByLabel("E-Mail-Adressen").fill(bob);
  await page.getByRole("button", { name: "Einladen" }).click();
  const invite = await linkFromMail(bob, INVITE_LINK, since);
  const b = await (await browser.newContext()).newPage();
  await b.goto(invite);
  await b.getByRole("link", { name: "Anmelden" }).click();
  await signIn(b, bob, new URL(invite).pathname);
  await b.getByRole("button", { name: "Workspace beitreten" }).click();
  await expect(b.getByRole("heading", { name: "Alle Boards" })).toBeVisible();

  await page.goto(workspaceUrl);
  await createBoard(page, "Feedback", "retro");
  await waitForEditor(page);
  await waitLive(page);
  const boardUrl = page.url();

  // Kommentar an ein Sticky (Taste C, Klick), mit @Erwähnung von Bob
  const [target] = await stickies(page);
  await page.evaluate((id) => window.__wytboard!.zoomToShape(id, { select: false }), target!.id);
  const at = await toPage(page, target!.x + target!.w / 2, target!.y + target!.h / 2);
  await page.keyboard.press("c");
  await page.mouse.click(at.x, at.y);
  const draft = page.getByRole("dialog", { name: "Kommentar" });
  const input = draft.getByRole("textbox");
  await input.fill("Bitte prüfen ");
  await input.pressSequentially("@");
  await expect(draft.getByRole("option")).toHaveCount(1);
  since = new Date(Date.now() - 1000);
  await input.press("Enter");
  await input.pressSequentially("danke!");
  await draft.getByRole("button", { name: "Senden" }).click();
  const thread = page.getByRole("dialog", { name: "Kommentar von Alice" });
  await expect(thread.getByTestId("comment")).toHaveCount(1);
  await expect(thread).toContainText("Bitte prüfen @");
  await expect(page.getByTestId("comment-pin")).toHaveCount(1);

  // Mail an Bob mit Link, der den Thread öffnet
  const link = await linkFromMail(
    bob,
    new RegExp(`${APP_URL.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/b/\\S+comment=[0-9a-f-]+`),
    since,
  );
  await b.goto(link);
  await waitForEditor(b);
  await expect(b.getByRole("dialog", { name: "Kommentar von Alice" })).toContainText("danke!");

  // Gast mit Kommentieren-Link antwortet – Alice sieht die Antwort live
  const commentUrl = await createLink(page, "Kommentieren");
  const viewUrl = await createLink(page, "Ansehen");
  await page.getByRole("button", { name: "Schließen", exact: true }).click();
  const gina = await openAsGuest(browser, commentUrl, "Gina");
  await gina.getByTestId("comment-pin").click();
  const ginaThread = gina.getByRole("dialog", { name: "Kommentar von Alice" });
  await ginaThread.getByRole("textbox", { name: "Antworten …" }).fill("Mache ich");
  await ginaThread.getByRole("button", { name: "Antworten" }).click();
  await expect(thread.getByTestId("comment")).toHaveCount(2);
  await expect(thread).toContainText("Gina");
  await expect(page.getByTestId("comment-pin")).toHaveText("2");

  // Ansehen-Gast liest, kann aber nicht kommentieren
  const vio = await openAsGuest(browser, viewUrl, "Vio");
  await vio.getByRole("button", { name: "Kommentare" }).click();
  await expect(vio.getByText("Mit deinem Link kannst du Kommentare lesen")).toBeVisible();
  await expect(vio.getByRole("button", { name: "+ Kommentar" })).toHaveCount(0);
  await vio.getByTestId("comment-pin").click();
  await expect(vio.getByRole("button", { name: "Antworten" })).toHaveCount(0);
  // Auch am Client vorbei lehnt der Server ab
  const status = await vio.evaluate(async (id) => {
    const res = await fetch(`/api/boards/${id}/comments`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-wyt-guest": "abcdefgh12",
        "x-wyt-guest-name": "Vio",
      },
      body: JSON.stringify({ x: 0, y: 0, body: "hack" }),
    });
    return res.status;
  }, new URL(boardUrl).pathname.split("/").pop());
  expect(status).toBe(403);

  // Auflösen: Pin verschwindet bei allen, steht unter „Aufgelöst“
  await thread.getByRole("button", { name: "Auflösen" }).click();
  await expect(gina.getByTestId("comment-pin")).toHaveCount(0);
  await expect(page.getByTestId("comment-pin")).toHaveCount(0);
  await page.getByRole("button", { name: "Kommentare" }).click();
  await page.getByRole("tab", { name: /Aufgelöst/ }).click();
  await expect(page.getByRole("complementary", { name: "Kommentare" })).toContainText(
    "Bitte prüfen",
  );
});

test("Done Sprint 5: Workshop mit Timer, Export (PNG, SVG, PDF, JSON), Versionen live", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  await newOwner(page, "Mo");
  await createBoard(page, "Workshop-Export", "retro");
  await waitForEditor(page);
  await waitLive(page);
  const total = (await shapes(page)).length;
  const [first] = await stickies(page);

  // Timer läuft (Workshop aus Sprint 5a)
  await page.getByRole("button", { name: "Workshop", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Workshop-Werkzeuge" })
    .getByRole("button", { name: "3 Min." })
    .click();
  await expect(page.getByRole("timer")).toBeVisible();

  const exportMenu = async () => {
    await page.getByRole("button", { name: "Exportieren" }).click();
    return page.getByRole("dialog", { name: "Board exportieren" });
  };

  const png = await downloaded(page, async () =>
    (await exportMenu()).getByRole("button", { name: "PNG-Bild" }).click(),
  );
  expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");

  const svg = (
    await downloaded(page, async () =>
      (await exportMenu()).getByRole("button", { name: "SVG-Grafik" }).click(),
    )
  ).toString("utf8");
  expect(svg).toContain("<svg xmlns=");
  expect(svg).toContain("Was lief gut?");
  expect(svg).toContain(first!.text.split(" ")[0]);

  const pdf = (
    await downloaded(page, async () =>
      (await exportMenu()).getByRole("button", { name: /^PDF/ }).click(),
    )
  ).toString("latin1");
  expect(pdf.startsWith("%PDF-1.4")).toBe(true);
  expect(pdf).toContain("/Type /Pages /Count 3");

  const backup = await downloaded(page, async () =>
    (await exportMenu()).getByRole("button", { name: "JSON-Backup" }).click(),
  );
  const parsed = JSON.parse(backup.toString("utf8")) as { format: string; shapes: unknown[] };
  expect(parsed.format).toBe("wytboard");
  expect(parsed.shapes).toHaveLength(total);

  // Backup wieder einfügen: Formen kommen zusätzlich dazu
  await page.getByRole("button", { name: "Importieren" }).click();
  const importer = page.getByRole("dialog", { name: "Mermaid importieren" });
  await importer.getByRole("tab", { name: "JSON-Backup" }).click();
  await importer.getByLabel("Backup-Datei wählen").setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: backup,
  });
  await expect(page.getByText(`${total} Formen aus dem Backup eingefügt`)).toBeVisible();
  await expect.poll(async () => (await shapes(page)).length).toBe(total * 2);

  // Versionen: speichern, alles löschen, ein zweiter Browser sieht das Wiederherstellen live
  const editUrl = await (async () => {
    const dialog = page.getByRole("dialog", { name: "Board teilen" });
    await page.getByRole("button", { name: "Teilen" }).click();
    await dialog.getByLabel("Rolle für neuen Link").selectOption({ label: "Bearbeiten" });
    await dialog.getByRole("button", { name: "Link erstellen" }).click();
    const url = await dialog.getByLabel("Link „Bearbeiten“").first().inputValue();
    await page.getByRole("button", { name: "Schließen", exact: true }).click();
    return url;
  })();
  const bea = await openAsGuest(browser, editUrl, "Bea");
  await expect.poll(async () => (await shapes(bea)).length).toBe(total * 2);

  await page.getByRole("button", { name: "Versionen" }).click();
  const versions = page.getByRole("complementary", { name: "Versionen" });
  await versions.getByLabel("Name (optional)").fill("Vor dem Aufräumen");
  await versions.getByRole("button", { name: "Version speichern" }).click();
  await expect(versions.getByTestId("versions")).toContainText("Vor dem Aufräumen");

  await page.evaluate(() => {
    const editor = window.__wytboard!;
    editor.selectAll();
    editor.deleteSelected();
  });
  await expect.poll(async () => (await shapes(bea)).length).toBe(0);

  page.once("dialog", (d) => void d.accept());
  await versions
    .getByRole("listitem")
    .filter({ hasText: "Vor dem Aufräumen" })
    .getByRole("button", { name: "Wiederherstellen" })
    .click();
  await expect.poll(async () => (await shapes(bea)).length).toBe(total * 2);
  await expect(bea.getByText(/Mo hat die Version vom .* wiederhergestellt/)).toBeVisible();
  // Vorher wurde der leere Stand gesichert
  await expect(versions.getByTestId("versions")).toContainText("Vor dem Wiederherstellen");
  // Undo nimmt das Wiederherstellen zurück
  await page.evaluate(() => window.__wytboard!.undo());
  await expect.poll(async () => (await shapes(bea)).length).toBe(0);
});
