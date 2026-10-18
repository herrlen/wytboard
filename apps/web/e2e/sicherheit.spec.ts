import { expect, test, type Page } from "@playwright/test";
import { APP_URL, MARKETING_URL } from "../playwright.config";
import { openNewBoard } from "./helpers/board";

/** Sammelt CSP-Verstöße der Seite (Ereignis im Browser und Konsolenmeldungen). */
async function watchCsp(page: Page): Promise<() => Promise<string[]>> {
  const console: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy|Refused to/i.test(message.text())) console.push(message.text());
  });
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __csp: string[] }).__csp = seen;
    document.addEventListener("securitypolicyviolation", (event) => {
      seen.push(`${event.violatedDirective} ${event.blockedURI}`);
    });
  });
  return async () => {
    const events = await page
      .evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? [])
      .catch(() => []);
    return [...console, ...events];
  };
}

test("Sicherheits-Header auf Marketing, App und API", async ({ page }) => {
  // Über den Browser: nur er löst app.localhost auf
  const get = async (url: string) => {
    const response = await page.goto(url);
    if (!response) throw new Error(`keine Antwort: ${url}`);
    return response;
  };
  for (const url of [`${MARKETING_URL}/`, `${APP_URL}/login`, `${MARKETING_URL}/health`]) {
    const headers = (await get(url)).headers();
    expect(headers["x-content-type-options"], url).toBe("nosniff");
    expect(headers["x-frame-options"], url).toBe("DENY");
    expect(headers["referrer-policy"], url).toBe("strict-origin-when-cross-origin");
    expect(headers["permissions-policy"], url).toContain("camera=()");
    expect(headers["x-powered-by"], url).toBeUndefined();
  }
  const login = await get(`${APP_URL}/login`);
  const csp = login.headers()["content-security-policy"] ?? "";
  expect(csp).toMatch(/script-src [^;]*'nonce-[A-Za-z0-9+/=]+'[^;]*'strict-dynamic'/);
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("object-src 'none'");
  // Next versieht seine Skripte mit derselben Nonce
  const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
  expect(await login.text()).toContain(`nonce="${nonce}"`);
  // Jede Anfrage bekommt eine neue Nonce
  const again = (await get(`${APP_URL}/login`)).headers()["content-security-policy"];
  expect(again).not.toBe(csp);
});

test("keine CSP-Verstöße auf Startseite, Login und Board mit Live-Verbindung", async ({ page }) => {
  test.setTimeout(90_000);
  const violations = await watchCsp(page);
  await page.goto(`${MARKETING_URL}/`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // Matomo-Tracker (/stat.js, ADR-006) ist geladen – ohne CSP-Verstoß
  const matomo = () => page.evaluate(() => typeof (window as { Matomo?: unknown }).Matomo);
  await expect.poll(matomo).toBe("object");
  expect(await violations()).toEqual([]);

  await page.goto(`${APP_URL}/login`);
  await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
  expect(await violations()).toEqual([]);

  await openNewBoard(page, "CSP-Test");
  // Verbindung zum Sync-Server (connect-src) und Schrift (font-src) laufen
  await expect(page.locator("[data-connection]")).toHaveAttribute("data-connection", "connected", {
    timeout: 15_000,
  });
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(matomo).toBe("object");
  expect(await violations()).toEqual([]);
});
