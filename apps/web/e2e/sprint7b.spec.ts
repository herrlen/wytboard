import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Browser } from "@playwright/test";
import { APP_URL, MARKETING_URL, MATOMO_URL } from "../playwright.config";

type Hit = {
  query: Record<string, string>;
  userAgent: string | null;
  forwardedFor: string | null;
  cookie: string | null;
  referer: string | null;
};

/*
 * Jeder Test surft mit eigenem User-Agent und zählt nur dessen Aufrufe – so stören verspätete
 * Aufrufe anderer Tests nicht, die sich dasselbe nachgebaute Matomo teilen.
 */
const newVisitor = async (browser: Browser, headers: Record<string, string> = {}) => {
  const userAgent = `wytboard-e2e/${randomUUID()}`;
  const context = await browser.newContext({ userAgent, extraHTTPHeaders: headers });
  return { context, userAgent };
};
const hits = async (request: APIRequestContext, userAgent: string): Promise<Hit[]> => {
  const all = (await (await request.get(`${MATOMO_URL}/hits`)).json()) as Hit[];
  return all.filter((hit) => hit.userAgent === userAgent);
};

test.describe("Statistik ohne Cookies", () => {
  test("zählt Aufrufe über /stat, ohne Cookies und mit gekürzter IP", async ({
    browser,
    request,
  }) => {
    const { context, userAgent } = await newVisitor(browser, {
      "X-Forwarded-For": "203.0.113.42",
    });
    const page = await context.newPage();
    const statRequests: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/stat/")) statRequests.push(new URL(r.url()).origin);
    });

    await page.goto(`${MARKETING_URL}/vorlagen`);
    await expect.poll(async () => (await hits(request, userAgent)).length).toBe(1);
    // Seitenwechsel ohne Neuladen zählt ebenfalls
    await page.getByRole("link", { name: "Online-Whiteboard" }).first().click();
    await expect.poll(async () => (await hits(request, userAgent)).length).toBe(2);

    const [first, second] = await hits(request, userAgent);
    expect(first?.query.idsite).toBe("1");
    expect(first?.query.url).toContain("/vorlagen");
    expect(first?.query.cookie).toBe("0");
    expect(second?.query.url).toContain("/online-whiteboard");
    for (const hit of [first, second]) {
      expect(hit?.forwardedFor).toBe("203.0.0.0");
      expect(hit?.cookie).toBeNull();
      expect(hit?.referer).toBeNull();
    }
    // Der Browser spricht nur mit wytboard.com, nie direkt mit Matomo
    expect(new Set(statRequests)).toEqual(new Set([MARKETING_URL]));
    expect(await context.cookies()).toEqual([]);
    await context.close();
  });

  test("Widerspruch auf /datenschutz stoppt die Messung", async ({ browser, request }) => {
    const { context, userAgent } = await newVisitor(browser);
    const page = await context.newPage();
    await page.goto(`${MARKETING_URL}/datenschutz`);
    const toggle = page.getByLabel("Meinen Besuch in der Statistik zählen");
    await expect(toggle).toBeChecked();
    await toggle.uncheck();
    await expect(page.getByText("Du hast widersprochen.")).toBeVisible();

    const before = (await hits(request, userAgent)).length;
    await page.goto(MARKETING_URL);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForTimeout(1500);
    expect(await hits(request, userAgent)).toHaveLength(before);

    // Zurücknehmen
    await page.goto(`${MARKETING_URL}/datenschutz`);
    await page.getByLabel("Meinen Besuch in der Statistik zählen").check();
    await expect(page.getByText("Dein Besuch wird anonymisiert gezählt.")).toBeVisible();
    await context.close();
  });

  test("Do Not Track: keine Messung", async ({ browser, request }) => {
    const { context, userAgent } = await newVisitor(browser);
    await context.addInitScript(() =>
      Object.defineProperty(navigator, "doNotTrack", { get: () => "1" }),
    );
    const page = await context.newPage();
    await page.goto(MARKETING_URL);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForTimeout(1500);
    expect(await hits(request, userAgent)).toHaveLength(0);
    await context.close();
  });

  test("App-Domain: keine Statistik, kein Proxy", async ({ page, request }) => {
    const statRequests: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/stat/")) statRequests.push(r.url());
    });
    await page.goto(`${APP_URL}/login`);
    await page.waitForTimeout(1500);
    expect(statRequests).toEqual([]);
    // app.localhost löst nur der Browser auf, nicht der API-Client von Playwright
    expect((await page.goto(`${APP_URL}/stat/m.js`))?.status()).toBe(404);
    expect((await request.get(`${MARKETING_URL}/stat/m.js`)).status()).toBe(200);
    expect((await request.get(`${MARKETING_URL}/stat/index.php`)).status()).toBe(404);
  });
});

test.describe("AGB und AVV", () => {
  for (const [path, heading] of [
    ["/agb", "Allgemeine Geschäftsbedingungen"],
    ["/avv", "Vertrag zur Auftragsverarbeitung"],
  ] as const) {
    test(`${path}: erreichbar, als Entwurf markiert, verlinkt`, async ({ page, request }) => {
      await page.goto(`${MARKETING_URL}${path}`);
      await expect(page.getByRole("heading", { level: 1 })).toContainText(heading);
      await expect(page.getByRole("note")).toContainText("Entwurf");
      await expect(page.locator("footer").locator(`a[href="${path}"]`)).toBeVisible();
      const sitemap = await (await request.get(`${MARKETING_URL}/sitemap.xml`)).text();
      expect(sitemap).toContain(`${MARKETING_URL}${path}<`);
    });
  }

  test("Login verlinkt AGB und AVV", async ({ page }) => {
    await page.goto(`${APP_URL}/login`);
    await expect(page.getByRole("link", { name: "AGB" })).toHaveAttribute(
      "href",
      `${MARKETING_URL}/agb`,
    );
    await expect(page.getByRole("link", { name: "AV-Vertrag" })).toHaveAttribute(
      "href",
      `${MARKETING_URL}/avv`,
    );
  });
});

test.describe("OG-Bild", () => {
  test("Startseite und Vorlagen haben ein PNG 1200×630", async ({ page, request }) => {
    for (const path of ["/", "/vorlagen/retro"]) {
      await page.goto(`${MARKETING_URL}${path}`);
      const og = await page.locator('meta[property="og:image"]').getAttribute("content");
      expect(og).toBeTruthy();
      await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute(
        "content",
        "1200",
      );
      await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
        "content",
        "summary_large_image",
      );
      const image = await request.get(new URL(og ?? "", MARKETING_URL).toString());
      expect(image.status()).toBe(200);
      expect(image.headers()["content-type"]).toBe("image/png");
      const bytes = await image.body();
      // PNG-Kopf: Breite und Höhe ab Byte 16
      expect(bytes.readUInt32BE(16)).toBe(1200);
      expect(bytes.readUInt32BE(20)).toBe(630);
    }
  });
});
