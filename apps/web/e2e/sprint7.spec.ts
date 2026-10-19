import { expect, test, type Page } from "@playwright/test";
import { APP_URL, MARKETING_URL } from "../playwright.config";
import { signIn, uniqueEmail } from "./helpers/auth";

const SHOTS = process.env.E2E_SCREENSHOTS;
const shot = async (page: Page, name: string, fullPage = false) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
};

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test.describe("Startseite", () => {
  test("Desktop hell: Hero, Abschnitte, Animation läuft im Bild", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(MARKETING_URL);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("lieber machen als meeten");
    await expect(page.getByRole("link", { name: "Kostenlos starten" }).first()).toBeVisible();
    for (const title of [
      "So funktioniert’s",
      "Für jede Art von Teamarbeit",
      "Alles, was ein Board braucht",
      "Häufige Fragen",
    ])
      await expect(page.getByRole("heading", { level: 2, name: title })).toBeVisible();
    // Die Hero-Szene startet im Bild
    await expect(page.locator('[data-play="true"]').first()).toBeAttached();
    await page.waitForTimeout(6000);
    await shot(page, "start-1440-hell");
    await shot(page, "start-1440-hell-ganz", true);
  });

  test("Mobil dunkel: gestapelt, kein horizontales Scrollen", async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 375, height: 812 },
      colorScheme: "dark",
    });
    const page = await context.newPage();
    await page.goto(MARKETING_URL);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await noHorizontalScroll(page)).toBe(true);
    await page.waitForTimeout(5000);
    await shot(page, "start-375-dunkel");
    await shot(page, "start-375-dunkel-ganz", true);
    await context.close();
  });

  test("Reduzierte Bewegung und ohne JavaScript: Endzustand sichtbar, nichts animiert", async ({
    browser,
  }) => {
    const reduced = await browser.newContext({ reducedMotion: "reduce" });
    const page = await reduced.newPage();
    await page.goto(MARKETING_URL);
    const sticky = page.locator(".wb-sticky").first();
    await expect(sticky).toHaveCSS("opacity", "1");
    expect(await sticky.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
    await reduced.close();

    const noJs = await browser.newContext({ javaScriptEnabled: false });
    const plain = await noJs.newPage();
    await plain.goto(MARKETING_URL);
    await expect(plain.locator(".wb-sticky").first()).toHaveCSS("opacity", "1");
    // Ohne JS stehen alle Einsatzbereiche untereinander
    for (const name of ["Brainstorming", "Roadmap & Planung", "Diagramme", "Workshops"])
      await expect(
        plain.locator("#einsatz").getByRole("heading", { level: 3, name }),
      ).toBeVisible();
    await noJs.close();
  });

  test("Einsatzbereiche als Tabs mit Pfeiltasten", async ({ page }) => {
    await page.goto(MARKETING_URL);
    const tabs = page.getByRole("tablist", { name: "Einsatzbereiche" });
    await tabs.getByRole("tab", { name: "Brainstorming" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(tabs.getByRole("tab", { name: "Roadmap & Planung" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByRole("tabpanel")).toContainText("Kanban-Boards mit Spalten und Karten");
  });
});

test.describe("Vorlagen-Seiten", () => {
  test("Galerie nach Kategorien, Detailseite mit Vorschau ohne JavaScript", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(`${MARKETING_URL}/vorlagen`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Kostenlose Whiteboard-Vorlagen",
    );
    await expect(page.locator("main a[href='/vorlagen/retro']")).toBeVisible();
    // Vorschauen sind serverseitig gezeichnete SVGs
    expect(await page.locator("a[href^='/vorlagen/'] svg").count()).toBeGreaterThanOrEqual(20);

    await page.goto(`${MARKETING_URL}/vorlagen/retro`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("kostenlose Vorlage");
    await expect(page).toHaveTitle(/kostenlose Vorlage \| wytboard/);
    await expect(
      page.getByRole("img", { name: /Vorschau der Vorlage/ }).locator("svg"),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Vorlage verwenden" })).toHaveAttribute(
      "href",
      `${APP_URL}/neu?vorlage=retro`,
    );
    await shot(page, "vorlage-retro");
    expect((await page.goto(`${MARKETING_URL}/vorlagen/gibt-es-nicht`))?.status()).toBe(404);
    await context.close();
  });

  test("„Vorlage verwenden“: neuer Nutzer landet nach Login und Workspace im Picker", async ({
    page,
  }) => {
    await signIn(page, uniqueEmail("vorlage-web"), "/neu?vorlage=kanban");
    // Ohne Workspace: erst Onboarding, die Vorlage reist mit
    await expect(page).toHaveURL(/\/onboarding\?vorlage=kanban/);
    await page.getByLabel("Dein Name").fill("Len");
    await page.getByLabel("Name des Workspaces").fill(`Vorlage ${Date.now().toString(36)}`);
    await page.getByRole("button", { name: "Workspace anlegen" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('[data-template="kanban"]')).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByLabel("Titel des neuen Boards")).toHaveValue("Kanban");
  });
});

test("SEO-Landingpages: erreichbar, eigener Titel, FAQ als strukturierte Daten, mobil ohne Scrollen", async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 800 } });
  const page = await context.newPage();
  const pages = {
    "/online-whiteboard": "Das Online-Whiteboard für Teams",
    "/mindmap-online": "Mindmap online erstellen",
    "/kanban-board-online": "Kanban-Board online",
    "/flussdiagramm-online": "Flussdiagramm online erstellen",
    "/miro-alternative": "Eine Whiteboard-Alternative aus Deutschland",
  };
  for (const [path, h1] of Object.entries(pages)) {
    const res = await page.goto(`${MARKETING_URL}${path}`);
    expect(res?.status(), path).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(h1);
    await expect(page).toHaveTitle(/\| wytboard$/);
    const ld = await page.locator('script[type="application/ld+json"]').first().textContent();
    expect(JSON.parse(ld!)["@type"]).toBe("FAQPage");
    expect(await noHorizontalScroll(page), path).toBe(true);
  }
  await page.goto(`${MARKETING_URL}/mindmap-online`);
  await shot(page, "landing-mindmap-375", true);
  await context.close();
});

test("Rechtstexte: erreichbar von Marketing-Seite und Login", async ({ page }) => {
  await page.goto(MARKETING_URL);
  await page.getByRole("contentinfo").getByRole("link", { name: "Impressum" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Impressum");
  await expect(page.getByText("Angaben gemäß § 5 DDG")).toBeVisible();
  await page.goto(`${APP_URL}/login`);
  await page.getByRole("link", { name: "Datenschutz" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Datenschutzerklärung");
  await expect(page.getByRole("heading", { name: "5. KI-Funktionen (wytAI)" })).toBeVisible();
});

test("Vorschaubild: og:image und Twitter-Karte auf Startseite und Vorlagen, /og.png ist ein PNG", async ({
  page,
}) => {
  for (const [path, title] of [
    ["/", "wytboard – Online-Whiteboard aus Deutschland"],
    ["/vorlagen", "Kostenlose Whiteboard-Vorlagen | wytboard"],
    ["/vorlagen/retro", "Retrospektive – kostenlose Vorlage | wytboard"],
  ] as const) {
    await page.goto(`${MARKETING_URL}${path}`);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      "content",
      `${MARKETING_URL}/og.png`,
    );
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", title);
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
      "content",
      "summary_large_image",
    );
    await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute(
      "content",
      `${MARKETING_URL}/og.png`,
    );
  }
  const res = await page.request.get(`${MARKETING_URL}/og.png`);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("image/png");
  const png = await res.body();
  // PNG-Kopf: Breite und Höhe ab Byte 16
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
});

test("AGB und AVV: aus Fußzeile, Login und Registrierung erreichbar, in der Sitemap", async ({
  page,
}) => {
  await page.goto(MARKETING_URL);
  const footer = page.getByRole("contentinfo");
  await footer.getByRole("link", { name: "AGB" }).click();
  await expect(page).toHaveURL(`${MARKETING_URL}/agb`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Allgemeine Geschäftsbedingungen",
  );
  await expect(page.getByRole("heading", { name: "4. Gäste über Share-Links" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "5. KI-Funktionen (wytAI)" })).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Auftragsverarbeitungsvertrag" }).click();
  await expect(page).toHaveURL(`${MARKETING_URL}/avv`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Auftragsverarbeitungsvertrag (AVV)",
  );
  await expect(page.getByText("Mittwald CM Service GmbH")).toBeVisible();
  await expect(page.getByRole("button", { name: "Drucken oder als PDF speichern" })).toBeVisible();
  await page.goto(MARKETING_URL);
  await page.getByRole("contentinfo").getByRole("link", { name: "AVV" }).click();
  await expect(page).toHaveURL(`${MARKETING_URL}/avv`);

  // Login: Rechts-Links unten; Registrierung: Hinweis auf AGB und Datenschutz
  await page.goto(`${APP_URL}/login`);
  await expect(
    page.getByRole("navigation", { name: "Rechtliches" }).getByRole("link", { name: "AGB" }),
  ).toHaveAttribute("href", `${MARKETING_URL}/agb`);
  await page.goto(`${APP_URL}/registrieren`);
  await expect(page.getByText("Mit der Registrierung akzeptierst du die AGB")).toBeVisible();
  await expect(
    page.getByRole("main").getByRole("link", { name: "AGB", exact: true }).first(),
  ).toHaveAttribute("href", `${MARKETING_URL}/agb`);

  const sitemap = await (await page.request.get(`${MARKETING_URL}/sitemap.xml`)).text();
  expect(sitemap).toContain(`<loc>${MARKETING_URL}/agb</loc>`);
  expect(sitemap).toContain(`<loc>${MARKETING_URL}/avv</loc>`);
});

test("Vor dem Livegang: noindex, robots.txt sperrt, Sitemap nur auf der Website, App-Domain noindex", async ({
  page,
}) => {
  await page.goto(MARKETING_URL);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  const ld = await page.locator('script[type="application/ld+json"]').first().textContent();
  expect(JSON.parse(ld!).map((x: { "@type": string }) => x["@type"])).toEqual([
    "Organization",
    "SoftwareApplication",
  ]);
  // E2E läuft ohne SITE_INDEXABLE: die Website bleibt gesperrt (offen: Unit-Test in seo.test.ts)
  const robots = await page.goto(`${MARKETING_URL}/robots.txt`);
  expect(await robots!.text()).toBe("User-agent: *\nDisallow: /\n");
  const sitemap = await page.goto(`${MARKETING_URL}/sitemap.xml`);
  expect(sitemap!.headers()["content-type"]).toContain("application/xml");
  const xml = await sitemap!.text();
  expect(xml).toContain(`<loc>${MARKETING_URL}/vorlagen/retro</loc>`);
  expect(xml).toContain(`${MARKETING_URL}/miro-alternative`);
  expect(xml).not.toContain(APP_URL);
  // App-Domain: robots.txt sperrt nicht (sonst sähe Google das noindex nie), keine Sitemap
  const appRobots = await page.goto(`${APP_URL}/robots.txt`);
  expect(await appRobots!.text()).toBe("User-agent: *\nAllow: /\n");
  expect((await page.goto(`${APP_URL}/sitemap.xml`))!.status()).toBe(404);
  await page.goto(`${APP_URL}/login`);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  const icon = await page.goto(`${MARKETING_URL}/icon.svg`);
  expect(icon?.status()).toBe(200);
});

test("X-Robots-Tag: App-Domain und API noindex, Website-Seiten nicht", async ({ page }) => {
  const header = async (url: string) => (await page.goto(url))!.headers()["x-robots-tag"];
  for (const url of [
    `${APP_URL}/`,
    `${APP_URL}/login`,
    `${APP_URL}/registrieren`,
    `${APP_URL}/s/gibt-es-nicht-1234567890`,
    `${APP_URL}/api/auth/get-session`,
    `${APP_URL}/health`,
    `${MARKETING_URL}/api/auth/get-session`,
  ])
    expect(await header(url), url).toBe("noindex, nofollow");
  for (const url of [
    `${MARKETING_URL}/`,
    `${MARKETING_URL}/vorlagen`,
    `${MARKETING_URL}/vorlagen/retro`,
    `${MARKETING_URL}/miro-alternative`,
    `${MARKETING_URL}/datenschutz`,
  ])
    expect(await header(url), url).toBeUndefined();
});
