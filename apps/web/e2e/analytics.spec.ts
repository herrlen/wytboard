import { createServer, type Server } from "node:http";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { APP_URL, MARKETING_URL, MATOMO_PORT, MATOMO_TOKEN } from "../playwright.config";
import {
  confirmRegistration,
  CONFIRM_LINK,
  linkFromMail,
  register,
  uniqueEmail,
} from "./helpers/auth";
import { drag, openNewBoard, toPage, waitForEditor } from "./helpers/board";

/*
 * Reichweitenmessung (ADR-006): Der Browser spricht nur mit /stat, die Web-App reicht an Matomo
 * weiter. Hier steht ein nachgebautes Matomo (MATOMO_URL der E2E-Instanz) und sammelt, was
 * ankommt. Jeder Test hat einen eigenen User-Agent – den reicht /stat durch, so lassen sich die
 * Aufrufe trotz paralleler Tests zuordnen.
 */

interface Hit {
  ua: string;
  params: URLSearchParams;
}

const hits: Hit[] = [];
let server: Server;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk: Buffer) => (body += chunk.toString("utf8")));
    req.on("end", () => {
      if (req.url?.startsWith("/matomo.php")) {
        hits.push({ ua: req.headers["user-agent"] ?? "", params: new URLSearchParams(body) });
      }
      res.writeHead(204).end();
    });
  });
  await new Promise<void>((resolve) => server.listen(MATOMO_PORT, "127.0.0.1", resolve));
});

test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

const marker = () => `e2e-matomo-${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;

async function trackedPage(browser: Browser): Promise<{ page: Page; ua: string }> {
  const ua = `Mozilla/5.0 (X11; Linux x86_64) Chrome/140.0 ${marker()}`;
  const page = await (await browser.newContext({ userAgent: ua })).newPage();
  return { page, ua };
}

const of = (ua: string) => hits.filter((h) => h.ua === ua);
const pageViews = (ua: string) =>
  of(ua)
    .filter((h) => h.params.has("action_name"))
    .map((h) => h.params.get("url"));
const events = (ua: string) =>
  of(ua)
    .filter((h) => h.params.has("e_c"))
    .map((h) => [h.params.get("e_c"), h.params.get("e_a"), h.params.get("e_n") ?? undefined]);

/** Kennungen dürfen in keinem Aufruf stehen (UUIDs, Slugs, Tokens, E-Mail-Adressen). */
function expectClean(ua: string, secrets: string[]) {
  for (const hit of of(ua)) {
    const all = decodeURIComponent(hit.params.toString());
    expect(all).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    expect(all).not.toContain("@");
    expect(all).not.toContain("token=");
    for (const secret of secrets) if (secret) expect(all).not.toContain(secret);
  }
}

test("Website: Seitenaufrufe ohne Doppelte, CTA-Klick, Übergang in die App mit Referrer", async ({
  browser,
}) => {
  const { page, ua } = await trackedPage(browser);
  const host = new URL(MARKETING_URL).host;
  // Was der Browser selbst an /stat schickt (vor der Allowlist des Servers)
  const sent: URLSearchParams[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.pathname !== "/stat") return;
    const params = new URLSearchParams(url.search);
    for (const [k, v] of new URLSearchParams(r.postData() ?? "")) params.append(k, v);
    sent.push(params);
  });
  await page.goto(`${MARKETING_URL}/?utm_source=e2e&gclid=weg#faq`);
  await expect.poll(() => pageViews(ua)).toEqual([`${MARKETING_URL}/?utm_source=e2e`]);
  const first = of(ua)[0]!.params;
  expect(first.get("action_name")).toBe(`${host}/Startseite`);
  // Was nur der Server setzen darf, setzt der Server: Site-ID, Token; der Browser schickt nichts davon
  expect(first.get("idsite")).toBe("6");
  expect(first.get("token_auth")).toBe(MATOMO_TOKEN);
  expect(first.get("_id")).toBeNull();

  // Routenwechsel in der Seite (Next-Link)
  await page.getByRole("banner").getByRole("link", { name: "Vorlagen", exact: true }).click();
  await page.waitForURL(`${MARKETING_URL}/vorlagen`);
  await page.getByRole("link", { name: /Retro/ }).first().click();
  await page.waitForURL(`${MARKETING_URL}/vorlagen/retro`);
  await expect
    .poll(() => pageViews(ua))
    .toEqual([
      `${MARKETING_URL}/?utm_source=e2e`,
      `${MARKETING_URL}/vorlagen`,
      `${MARKETING_URL}/vorlagen/retro`,
    ]);
  const titles = of(ua)
    .filter((h) => h.params.has("action_name"))
    .map((h) => h.params.get("action_name"));
  expect(titles).toEqual([`${host}/Startseite`, `${host}/Vorlagen`, `${host}/Vorlage retro`]);
  expect(of(ua).at(-1)!.params.get("urlref")).toBe(`${MARKETING_URL}/vorlagen`);

  // CTA „Vorlage verwenden“ führt in die App (Login), dort Seitenaufruf mit Website als Herkunft
  await page.locator('[data-cta="vorlage"]').click();
  await page.waitForURL((url) => url.host === new URL(APP_URL).host);
  await expect.poll(() => events(ua)).toContainEqual(["Marketing", "CTA Click", "vorlage"]);
  await expect.poll(() => pageViews(ua).at(-1)).toBe(`${APP_URL}/login`);
  const login = of(ua).findLast((h) => h.params.has("action_name"))!.params;
  // Referrer-Policy strict-origin-when-cross-origin: von der Website kommt nur die Herkunft an
  expect(login.get("urlref")).toBe(`${MARKETING_URL}/`);
  expect(login.get("action_name")).toBe(`${new URL(APP_URL).host}/Anmelden`);
  // Kein Seitenaufruf doppelt
  await page.waitForTimeout(1500);
  expect(pageViews(ua)).toHaveLength(4);
  expectClean(ua, ["gclid", "faq"]);
  // disableBrowserFeatureDetection, disablePerformanceTracking: keine Geräte-Merkmale, keine Ladezeiten
  expect(sent.length).toBeGreaterThan(0);
  for (const params of sent) {
    for (const key of ["res", "cookie", "pdf", "fla", "pf_net", "pf_srv", "gt_ms"]) {
      expect(params.has(key), `${key} in ${params.toString()}`).toBe(false);
    }
    // Client Hints nicht abgefragt (leer), keine Besucher-Kennung
    expect(params.get("uadata") ?? "{}").toBe("{}");
    expect(params.get("_id") ?? "").toBe("");
  }
  await page.context().close();
});

test("App: Registrierung, Board anlegen, Live-Sitzung, kein Aufruf beim Zeichnen, Export, Share-Link", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { page, ua } = await trackedPage(browser);

  // Registrierung mit Bestätigungslink (Token im Fragment) → Signup completed
  const email = uniqueEmail("matomo");
  const since = await register(page, email);
  const link = await linkFromMail(email, CONFIRM_LINK, since);
  await confirmRegistration(page, link);
  await page.waitForURL((url) => url.pathname === "/onboarding");
  await expect.poll(() => events(ua)).toContainEqual(["Account", "Signup completed", undefined]);
  expect(pageViews(ua)).toContain(`${APP_URL}/registrieren/bestaetigen`);

  // Workspace und Board (leer) über das Dashboard
  const workspaceName = `Matomo ${Date.now().toString(36)}`;
  await page.getByLabel("Name des Workspaces").fill(workspaceName);
  await page.getByRole("button", { name: "Workspace anlegen" }).click();
  await page.waitForURL((url) => url.pathname.startsWith("/w/"));
  const slug = new URL(page.url()).pathname.split("/")[2]!;
  await page.getByLabel("Neues Board").fill("Geheimer Boardtitel");
  await page.getByRole("button", { name: "+ Neues Board" }).click();
  await page.getByRole("dialog").locator('[data-template="retro"]').click();
  await page.getByRole("dialog").getByRole("button", { name: "Board erstellen" }).click();
  await page.waitForURL((url) => url.pathname.startsWith("/b/"));
  await waitForEditor(page);
  const boardId = new URL(page.url()).pathname.split("/")[2]!;
  await expect.poll(() => events(ua)).toContainEqual(["Board", "Created", "retro"]);
  await expect.poll(() => events(ua)).toContainEqual(["Collab", "Session joined", "member"]);
  expect(pageViews(ua)).toEqual(expect.arrayContaining([`${APP_URL}/w/:id`, `${APP_URL}/b/:id`]));
  const boardView = of(ua).find((h) => h.params.get("url") === `${APP_URL}/b/:id`)!.params;
  expect(boardView.get("action_name")).toBe(`${new URL(APP_URL).host}/Board`);

  // Zeichnen, verschieben, schwenken: kein einziger Aufruf
  await page.waitForTimeout(1000);
  const before = of(ua).length;
  await page.keyboard.press("r");
  const a = await toPage(page, 100, 100);
  const b = await toPage(page, 300, 220);
  await drag(page, a, b);
  await drag(page, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, { x: b.x + 80, y: b.y + 60 });
  for (let i = 0; i < 30; i++) await page.mouse.move(200 + i * 10, 300 + (i % 5) * 7);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(2000);
  expect(of(ua).length).toBe(before);

  // Export (Download) → Export/png
  await page.getByRole("button", { name: "Exportieren" }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page
      .getByRole("dialog", { name: "Board exportieren" })
      .getByRole("button", { name: "PNG-Bild" })
      .click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.png$/);
  await expect.poll(() => events(ua)).toContainEqual(["Export", "png", undefined]);

  // Share-Link → Board/Shared; der Gast zählt als eigene Sitzung mit /s/:id
  await page.getByRole("button", { name: "Teilen" }).click();
  const dialog = page.getByRole("dialog", { name: "Board teilen" });
  await dialog.getByRole("button", { name: "Link erstellen" }).click();
  const shareUrl = await dialog
    .getByLabel(/^Link „/)
    .first()
    .inputValue();
  await expect.poll(() => events(ua)).toContainEqual(["Board", "Shared", undefined]);
  const shareToken = new URL(shareUrl).pathname.split("/")[2]!;

  const guest = await trackedPage(browser);
  const response = await guest.page.goto(shareUrl);
  expect(response!.headers()["x-robots-tag"]).toBe("noindex, nofollow");
  await guest.page.getByLabel("Wie sollen dich die anderen sehen?").fill("Gast Geheim");
  await guest.page.getByRole("button", { name: "Board öffnen" }).click();
  await waitForEditor(guest.page);
  await expect.poll(() => pageViews(guest.ua)).toEqual([`${APP_URL}/s/:id`]);
  await expect.poll(() => events(guest.ua)).toContainEqual(["Collab", "Session joined", "guest"]);
  const guestView = of(guest.ua)[0]!.params;
  expect(guestView.get("action_name")).toBe(`${new URL(APP_URL).host}/Geteiltes Board`);

  // Keine Kennungen, Namen oder Titel in irgendeinem Aufruf
  const secrets = [boardId, slug, shareToken, "Geheimer Boardtitel", "Gast Geheim", workspaceName];
  expectClean(ua, secrets);
  expectClean(guest.ua, secrets);
  // Jede Seite genau einmal, auch nach dem Neuverbinden
  const views = pageViews(ua);
  expect(views.filter((u) => u === `${APP_URL}/b/:id`)).toHaveLength(1);
  expect(events(ua).filter((e) => e[0] === "Collab")).toHaveLength(1);
  await guest.page.context().close();
  await page.context().close();
});

test("Einladung zählt nur die Anzahl", async ({ browser }) => {
  const { page, ua } = await trackedPage(browser);
  await openNewBoard(page);
  await page.goto(page.url().replace(/\/b\/.*/, "/"));
  await page.waitForURL((url) => url.pathname.startsWith("/w/"));
  const slug = new URL(page.url()).pathname.split("/")[2]!;
  await page.goto(`${APP_URL}/w/${slug}/mitglieder`);
  const invited = [uniqueEmail("eingeladen"), uniqueEmail("eingeladen")];
  await page.getByLabel("E-Mail-Adressen").fill(invited.join(", "));
  await page.getByRole("button", { name: "Einladen" }).click();
  await expect(page.getByRole("status").first()).toContainText(invited[0]!);
  await expect
    .poll(() =>
      of(ua)
        .filter((h) => h.params.get("e_a") === "Member invited")
        .map((h) => [h.params.get("e_c"), h.params.get("e_v")]),
    )
    .toEqual([["Team", "2"]]);
  expect(pageViews(ua).at(-1)).toBe(`${APP_URL}/w/:id/mitglieder`);
  expectClean(ua, [slug, ...invited]);
  await page.context().close();
});

test("Matomo-Proxy: nur Allowlist, Body begrenzt, beide Hosts, nicht indexiert", async ({
  page,
}) => {
  for (const base of [MARKETING_URL, APP_URL]) {
    const js = await page.goto(`${base}/stat.js`);
    expect(js!.status(), base).toBe(200);
    expect(await js!.text()).toContain("Matomo");
  }
  const name = marker();
  const status = await page.evaluate(async (actionName) => {
    const query = new URLSearchParams({
      action_name: actionName,
      url: "https://wytboard.com/",
      token_auth: "fremd",
      cip: "1.2.3.4",
      idsite: "99",
      uid: "a",
    });
    const res = await fetch(`/stat?${query}`, { method: "POST" });
    return [res.status, res.headers.get("x-robots-tag")];
  }, name);
  expect(status).toEqual([204, "noindex, nofollow"]);
  await expect.poll(() => hits.some((h) => h.params.get("action_name") === name)).toBe(true);
  const forwarded = hits.find((h) => h.params.get("action_name") === name)!.params;
  expect(forwarded.get("token_auth")).toBe(MATOMO_TOKEN);
  expect(forwarded.get("idsite")).toBe("6");
  expect(forwarded.get("cip")).not.toBe("1.2.3.4");
  expect(forwarded.get("uid")).toBeNull();

  const tooLarge = await page.evaluate(async () => {
    const res = await fetch("/stat", { method: "POST", body: "e_c=" + "x".repeat(20_000) });
    return res.status;
  });
  expect(tooLarge).toBe(413);
});

/** Lädt die Seite /stat.js oder schickt an /stat? (Browser-Seite, egal welcher Host) */
function statRequests(page: Page): string[] {
  const seen: string[] = [];
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname;
    if (path === "/stat" || path === "/stat.js") seen.push(path);
  });
  return seen;
}

test("Widerspruch: Schalter auf der Datenschutzseite stoppt die Messung, zurücknehmbar", async ({
  browser,
}) => {
  const { page, ua } = await trackedPage(browser);
  await page.goto(`${MARKETING_URL}/datenschutz`);
  await expect.poll(() => pageViews(ua)).toEqual([`${MARKETING_URL}/datenschutz`]);
  await expect(page.getByRole("status")).toContainText("Gerät aktiv.");

  // Per Tastatur erreichbar und auslösbar
  const off = page.getByRole("button", { name: "Messung auf diesem Gerät deaktivieren" });
  await off.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("deaktiviert");
  const cookie = (await page.context().cookies()).find((c) => c.name === "wyt_optout");
  expect(cookie?.value).toBe("1");
  expect(cookie?.httpOnly).toBe(false);
  expect(cookie!.expires - Date.now() / 1000).toBeGreaterThan(399 * 86_400);

  // Ab jetzt nichts mehr: Routenwechsel, Neuladen (dann lädt nicht einmal /stat.js)
  const seen = statRequests(page);
  await page.getByRole("banner").getByRole("link", { name: "Vorlagen", exact: true }).click();
  await page.waitForURL(`${MARKETING_URL}/vorlagen`);
  await page.goto(`${MARKETING_URL}/`);
  await page.waitForTimeout(1500);
  expect(seen).toEqual([]);
  expect(pageViews(ua)).toEqual([`${MARKETING_URL}/datenschutz`]);

  // Zurücknehmen: ab dem nächsten Seitenaufruf wird wieder gemessen
  await page.goto(`${MARKETING_URL}/datenschutz`);
  await page.getByRole("button", { name: "Messung auf diesem Gerät aktivieren" }).click();
  await expect(page.getByRole("status")).toContainText("Gerät aktiv.");
  expect((await page.context().cookies()).some((c) => c.name === "wyt_optout")).toBe(false);
  await page.goto(`${MARKETING_URL}/vorlagen`);
  await expect.poll(() => pageViews(ua)).toContain(`${MARKETING_URL}/vorlagen`);
  await page.context().close();
});

test("Widerspruch gilt in der App, ebenso Do Not Track und Global Privacy Control", async ({
  browser,
}) => {
  // Live gilt das Cookie für wytboard.com samt app.; lokal sind die Hosts getrennt, daher beide
  const optOut = await trackedPage(browser);
  await optOut.page.context().addCookies(
    [APP_URL, MARKETING_URL].map((url) => ({
      name: "wyt_optout",
      value: "1",
      url,
      sameSite: "Lax" as const,
    })),
  );
  // GPC nur als Header (ohne Skript): der Server bindet den Tracker gar nicht erst ein
  const gpcHeader = await trackedPage(browser);
  await gpcHeader.page.context().setExtraHTTPHeaders({ "Sec-GPC": "1" });
  // DNT bzw. GPC nur im Browser: der Tracker startet nicht
  const dnt = await trackedPage(browser);
  await dnt.page.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, "doNotTrack", { get: () => "1" }),
  );
  const gpc = await trackedPage(browser);
  await gpc.page.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, "globalPrivacyControl", { get: () => true }),
  );

  for (const { page, ua } of [optOut, gpcHeader, dnt, gpc]) {
    const seen = statRequests(page);
    await page.goto(`${APP_URL}/login`);
    await page.goto(`${APP_URL}/registrieren`);
    await page.goto(`${MARKETING_URL}/`);
    await page.waitForTimeout(1500);
    // Ohne Widerspruch lädt /stat.js; hier höchstens das Skript (Browser-Signal), nie ein Aufruf
    expect(
      seen.filter((p) => p === "/stat"),
      ua,
    ).toEqual([]);
    expect(of(ua), ua).toEqual([]);
    await page.context().close();
  }
});

test("Matomo-Proxy verwirft Aufrufe mit Widerspruch, Do Not Track oder GPC", async () => {
  const names: string[] = [];
  const refusals: Record<string, string>[] = [
    { Cookie: "wyt_optout=1" },
    { DNT: "1" },
    { "Sec-GPC": "1" },
  ];
  for (const headers of refusals) {
    const name = marker();
    names.push(name);
    const res = await fetch(`${MARKETING_URL}/stat?${new URLSearchParams({ action_name: name })}`, {
      method: "POST",
      headers,
    });
    expect(res.status).toBe(204);
  }
  // Gegenprobe: ohne Widerspruch kommt derselbe Aufruf an
  const control = marker();
  await fetch(`${MARKETING_URL}/stat?${new URLSearchParams({ action_name: control })}`, {
    method: "POST",
  });
  await expect.poll(() => hits.some((h) => h.params.get("action_name") === control)).toBe(true);
  expect(hits.filter((h) => names.includes(h.params.get("action_name") ?? ""))).toEqual([]);
});
