import { expect, test, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { APP_URL, MARKETING_URL } from "../playwright.config";
import {
  CONFIRM_LINK,
  confirmRegistration,
  linkFromMail,
  register,
  uniqueEmail,
} from "./helpers/auth";
import { createBoard, waitForEditor } from "./helpers/board";

/*
 * Bestandsaufnahme Cookies, Browser-Speicher und fremde Hosts (Datenschutz Abschnitt 8, ADR-006):
 * Website und App werden anonym, angemeldet und als Gast über einen Share-Link durchlaufen. Alles,
 * was dabei im Browser landet, muss in der Liste unten stehen – sie entspricht der Tabelle der
 * Datenschutzerklärung. Kommt etwas Neues hinzu, gehört es erst dorthin (und ist es nicht technisch
 * notwendig, braucht es eine Einwilligung – dann gibt es auch ein Banner).
 *
 * Die Tabelle des Laufs hängt als Anhang „speicher.md“ am Testergebnis.
 */

/** Technisch notwendig (§ 25 Abs. 2 Nr. 2 TDDDG) – siehe Datenschutzerklärung Abschnitt 8. */
const ALLOWED_COOKIES = new Set([
  "better-auth.session_token", // Anmeldung (auf https mit Präfix __Secure-)
  "better-auth.session_data", // Zwischenspeicher der Sitzung, 5 Minuten
  "better-auth.state", // Anmeldung über Google, Ablauf absichern
  "wyt_share", // Gast über Share-Link: Zugriff auf das Board
  "wyt_guest", // Gast: signierte Kennung
  "wytboard_lang", // Sprachwahl (nur nach Klick auf DE | EN)
  "wyt_optout", // Widerspruch gegen die Reichweitenmessung (nur nach Klick)
]);
const ALLOWED_LOCAL_STORAGE = new Set([
  "wytboard.guestName", // Gastname, nur nach Eingabe
  "wytboard.timerSound", // Ton am Timer-Ende aus/an, nur nach Klick
]);
const ALLOWED_SESSION_STORAGE = new Set<string>();
const ALLOWED_INDEXED_DB = new Set<string>();

interface CookieRow {
  name: string;
  domain: string;
  httpOnly: boolean;
  secure: boolean;
  sameSite: string;
  lifetime: string;
  where: Set<string>;
}

interface StorageRow {
  kind: "localStorage" | "sessionStorage" | "IndexedDB" | "Cache Storage" | "Service Worker";
  origin: string;
  key: string;
  where: Set<string>;
}

const cookies = new Map<string, CookieRow>();
const storage = new Map<string, StorageRow>();
const thirdParty = new Map<string, Set<string>>();
const LOCAL_HOSTS = new Set(["localhost", "app.localhost", "127.0.0.1"]);

test.describe.configure({ mode: "serial" });

function lifetime(expires: number): string {
  if (expires < 0) return "Sitzung";
  const seconds = expires - Date.now() / 1000;
  if (seconds > 86_400 * 2) return `${Math.round(seconds / 86_400)} Tage`;
  if (seconds > 7_200) return `${Math.round(seconds / 3_600)} Stunden`;
  return `${Math.round(seconds / 60)} Minuten`;
}

/** Fremde Hosts erfassen und abbrechen – kein Testlauf spricht mit dem Netz. */
async function watch(context: BrowserContext, label: string): Promise<void> {
  await context.route(
    (url) => url.protocol.startsWith("http") && !LOCAL_HOSTS.has(url.hostname),
    async (route) => {
      const host = new URL(route.request().url()).hostname;
      (thirdParty.get(host) ?? thirdParty.set(host, new Set()).get(host)!).add(label);
      await route.abort();
    },
  );
}

/** Stand von Cookies und Speicher nach einer Seite. */
async function snapshot(page: Page, where: string): Promise<void> {
  await page.waitForLoadState("load");
  // Tracker und nachgeladene Teile bekommen einen Moment
  await page.waitForTimeout(400);
  for (const c of await page.context().cookies()) {
    const key = `${c.name}@${c.domain}`;
    const row = cookies.get(key) ?? {
      name: c.name,
      domain: c.domain,
      httpOnly: c.httpOnly,
      secure: c.secure,
      sameSite: c.sameSite,
      lifetime: lifetime(c.expires),
      where: new Set<string>(),
    };
    row.where.add(where);
    cookies.set(key, row);
  }
  const found = await page.evaluate(async () => {
    const out: { kind: StorageRow["kind"]; key: string }[] = [];
    try {
      for (const key of Object.keys(localStorage)) out.push({ kind: "localStorage", key });
      for (const key of Object.keys(sessionStorage)) out.push({ kind: "sessionStorage", key });
    } catch {
      // kein Speicherzugriff (about:blank o. ä.)
    }
    try {
      for (const db of await indexedDB.databases()) out.push({ kind: "IndexedDB", key: db.name! });
      for (const key of await caches.keys()) out.push({ kind: "Cache Storage", key });
      for (const reg of await navigator.serviceWorker.getRegistrations()) {
        out.push({ kind: "Service Worker", key: reg.scope });
      }
    } catch {
      // Fehlerseite (abgebrochene Weiterleitung) – dort gibt es keinen Speicher der Anwendung
    }
    return { origin: location.origin, out };
  });
  for (const { kind, key } of found.out) {
    const id = `${kind}:${found.origin}:${key}`;
    const row = storage.get(id) ?? { kind, origin: found.origin, key, where: new Set<string>() };
    row.where.add(where);
    storage.set(id, row);
  }
}

async function visit(page: Page, url: string, where = new URL(url).pathname): Promise<void> {
  const res = await page.goto(url);
  expect(res?.status(), url).toBeLessThan(400);
  await snapshot(page, `${new URL(url).host}${where}`);
}

function table(): string {
  const lines = [
    "| Cookie | Domain | HttpOnly | Secure | SameSite | Laufzeit | gesehen auf |",
    "| --- | --- | --- | --- | --- | --- | --- |",
    ...[...cookies.values()].map(
      (c) =>
        `| ${c.name} | ${c.domain} | ${c.httpOnly ? "ja" : "nein"} | ${c.secure ? "ja" : "nein"} | ${c.sameSite} | ${c.lifetime} | ${[...c.where].slice(0, 3).join(", ")}${c.where.size > 3 ? ` (+${c.where.size - 3})` : ""} |`,
    ),
    "",
    "| Speicher | Herkunft | Schlüssel | gesehen auf |",
    "| --- | --- | --- | --- |",
    ...[...storage.values()].map(
      (s) => `| ${s.kind} | ${s.origin} | ${s.key} | ${[...s.where].slice(0, 3).join(", ")} |`,
    ),
    "",
    "| Fremder Host | bei |",
    "| --- | --- |",
    ...[...thirdParty].map(([host, at]) => `| ${host} | ${[...at].join(", ")} |`),
  ];
  return lines.join("\n");
}

test.afterAll(async () => {
  // Für die Bestandsaufnahme im Terminal (auch wenn eine Prüfung fehlschlägt)
  console.log(`\nBestandsaufnahme Cookies und Speicher\n\n${table()}\n`);
});

async function report(testInfo: TestInfo) {
  await testInfo.attach("speicher.md", { body: table(), contentType: "text/markdown" });
}

test("Website anonym: keine Cookies, kein Speicher, keine fremden Hosts", async ({
  browser,
}, testInfo) => {
  test.setTimeout(120_000);
  const context = await browser.newContext();
  await watch(context, "Website anonym");
  const page = await context.newPage();
  const sitemap = await (await fetch(`${MARKETING_URL}/sitemap.xml`)).text();
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => {
    const u = new URL(m[1]!);
    return `${MARKETING_URL}${u.pathname}`;
  });
  expect(urls.length).toBeGreaterThan(10);
  expect(urls.some((u) => u.includes("/vorlagen/"))).toBe(true);
  for (const url of urls) await visit(page, url);

  expect(await context.cookies()).toEqual([]);
  expect([...storage.values()]).toEqual([]);
  expect([...thirdParty.keys()]).toEqual([]);
  await report(testInfo);
  await context.close();
});

test("App anonym, Registrierung, angemeldet, Gast über Share-Link: nur notwendige Einträge", async ({
  browser,
}, testInfo) => {
  test.setTimeout(180_000);
  const context = await browser.newContext();
  await watch(context, "App");
  const page = await context.newPage();

  // Anonym: Anmeldung, Registrierung, Passwort vergessen – ohne Cookies und Speicher
  for (const path of ["/login", "/registrieren", "/passwort-vergessen"]) {
    await visit(page, `${APP_URL}${path}`);
  }
  expect(await context.cookies()).toEqual([]);

  // Google-Knopf: kein Aufruf bei Google, bevor jemand klickt
  expect([...thirdParty.keys()]).toEqual([]);

  // Registrierung mit Bestätigungslink → Onboarding → Workspace → Board
  const email = uniqueEmail("speicher");
  const since = await register(page, email);
  const link = await linkFromMail(email, CONFIRM_LINK, since);
  await confirmRegistration(page, link);
  await page.waitForURL((url) => url.pathname === "/onboarding");
  await snapshot(page, "app/onboarding");
  await page.getByLabel("Dein Name").fill("Speicher-Test");
  await page.getByLabel("Name des Workspaces").fill(`Speicher ${Date.now().toString(36)}`);
  await page.getByRole("button", { name: "Workspace anlegen" }).click();
  await expect(page.getByRole("heading", { name: "Alle Boards" })).toBeVisible();
  const dashboard = page.url();
  await snapshot(page, "app/w/:slug");
  for (const sub of ["einstellungen", "mitglieder", "papierkorb"]) {
    await visit(page, `${dashboard}/${sub}`, `/w/:slug/${sub}`);
  }
  await visit(page, `${MARKETING_URL}/`, "/ (angemeldet)");
  await visit(page, dashboard, "/w/:slug");
  await createBoard(page, "Speicher");
  await waitForEditor(page);
  await expect(page.locator("[data-connection]")).toHaveAttribute("data-connection", "connected", {
    timeout: 15_000,
  });
  await snapshot(page, "app/b/:id");

  // Share-Link erstellen, Gast öffnet ihn in einem eigenen Browser
  await page.getByRole("button", { name: "Teilen" }).click();
  const share = page.getByRole("dialog", { name: "Board teilen" });
  await share.getByLabel("Rolle für neuen Link").selectOption({ label: "Bearbeiten" });
  await share.getByRole("button", { name: "Link erstellen" }).click();
  const shareUrl = await share.getByLabel("Link „Bearbeiten“").first().inputValue();

  const guestContext = await browser.newContext();
  await watch(guestContext, "Gast");
  const guest = await guestContext.newPage();
  await visit(guest, shareUrl, "/s/:token (vor Namen)");
  await guest.getByLabel("Wie sollen dich die anderen sehen?").fill("Gina");
  await guest.getByRole("button", { name: "Board öffnen" }).click();
  await waitForEditor(guest);
  await snapshot(guest, "app/s/:token (Gast)");

  // Sprachwahl (nur nach Klick) – auf der Website
  await visit(page, `${MARKETING_URL}/`, "/ (vor Sprachwahl)");
  await page.getByRole("button", { name: "English" }).first().click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await snapshot(page, "/ (nach Klick EN)");

  // Abmelden: neuer Browser, Google-Knopf geklickt (Weiterleitung zu Google abgefangen)
  const googleContext = await browser.newContext();
  await watch(googleContext, "nach Klick „Mit Google anmelden“");
  const google = await googleContext.newPage();
  await visit(google, `${APP_URL}/login`, "/login (Google)");
  const toGoogle = google.waitForRequest(/accounts\.google\.com/);
  await google.getByRole("button", { name: "Mit Google anmelden" }).click();
  await toGoogle;
  await snapshot(google, "/login (nach Klick Google)");

  await report(testInfo);
  for (const c of cookies.values()) expect([...ALLOWED_COOKIES], c.name).toContain(c.name);
  for (const s of storage.values()) {
    const allowed = {
      localStorage: ALLOWED_LOCAL_STORAGE,
      sessionStorage: ALLOWED_SESSION_STORAGE,
      IndexedDB: ALLOWED_INDEXED_DB,
      "Cache Storage": new Set<string>(),
      "Service Worker": new Set<string>(),
    }[s.kind];
    expect([...allowed], `${s.kind} ${s.key}`).toContain(s.key);
  }
  // Der einzige fremde Host: Google – und nur nach dem Klick auf den Knopf
  expect([...thirdParty.keys()]).toEqual(["accounts.google.com"]);
  expect([...thirdParty.get("accounts.google.com")!]).toEqual(["nach Klick „Mit Google anmelden“"]);
  await Promise.all([guestContext.close(), googleContext.close(), context.close()]);
});
