import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

// Eigener Port, damit lokal laufende Dienste auf 3000 nicht stören.
export const PORT = Number(process.env.E2E_PORT ?? 3100);
export const MARKETING_URL = `http://localhost:${PORT}`;
export const APP_URL = `http://app.localhost:${PORT}`;
export const MAILPIT_URL = process.env.MAILPIT_URL ?? "http://localhost:8026";
export const SYNC_PORT = Number(process.env.E2E_SYNC_PORT ?? 3101);
/** Nachgebautes Matomo (e2e/analytics.spec.ts): nimmt die weitergereichten Aufrufe von /stat an. */
export const MATOMO_PORT = Number(process.env.E2E_MATOMO_PORT ?? PORT + 2);
export const MATOMO_TOKEN = "e2e-matomo-token-nur-fuer-tests";
export const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://wytboard:wytboard@localhost:5452/wytboard";
const SYNC_SECRET = "e2e-sync-nur-fuer-tests-mindestens-32-zeichen";
/** Betreiber für /admin (ADR-003); CI setzt SUPERADMIN_EMAILS, lokal gilt dieser Wert. */
export const SUPERADMIN_EMAIL = (process.env.SUPERADMIN_EMAILS ?? "e2e-operator@example.test")
  .split(",")[0]!
  .trim();

/** Test-Konto mit Freemail-Adresse (ADR-007, TESTER_EMAILS) – nur für Einladungen, nie angemeldet. */
export const TESTER_EMAIL = (process.env.TESTER_EMAILS ?? "e2e-tester@gmail.com")
  .split(",")[0]!
  .trim();

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Lokal laufen Next, Sync, Postgres, Mailpit und die Browser auf demselben Rechner. Mit der
  // Vorgabe (halbe Kernzahl, auf Lens Mac 6) wurde die Suite wackelig: 5-s-Sichtbarkeits-Timeouts,
  // Mails zu spät – jedes Mal andere Tests. Mit 2 Workern stabil. CI behält die Vorgabe;
  // `--workers=<n>` überschreibt beides.
  workers: process.env.CI ? undefined : 2,
  reporter: process.env.CI ? "github" : "list",
  use: { trace: "on-first-retry" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      // Sync-Server (WebSocket) – Board-Seiten verbinden sich live dorthin
      command: "pnpm --filter @wytboard/sync start",
      url: `http://localhost:${SYNC_PORT}/health`,
      reuseExistingServer: false,
      env: { PORT: String(SYNC_PORT), DATABASE_URL, SYNC_SECRET },
    },
    {
      command: "pnpm start",
      url: `${MARKETING_URL}/health`,
      reuseExistingServer: false,
      // HOSTNAME 0.0.0.0 wie im Container; mit 127.0.0.1 hält Next den Rewrite für extern (Schleife).
      env: {
        PORT: String(PORT),
        HOSTNAME: "0.0.0.0",
        APP_URL,
        MARKETING_URL,
        DATABASE_URL,
        SYNC_SECRET,
        NEXT_PUBLIC_SYNC_URL: `ws://localhost:${SYNC_PORT}`,
        AUTH_SECRET: "e2e-nur-fuer-tests-mindestens-32-zeichen-lang",
        SMTP_HOST: process.env.SMTP_HOST ?? "localhost",
        SMTP_PORT: process.env.SMTP_PORT ?? "1026",
        RATE_LIMITS: "off",
        // KI ohne Netz: fester Test-Anbieter
        AI_FAKE: "1",
        // Reichweitenmessung an, Ziel ist das nachgebaute Matomo des Tests (sonst läuft es ins Leere)
        MATOMO_URL: `http://127.0.0.1:${MATOMO_PORT}`,
        MATOMO_SITE_ID: "6",
        MATOMO_TOKEN,
        SUPERADMIN_EMAILS: SUPERADMIN_EMAIL,
        TESTER_EMAILS: TESTER_EMAIL,
        // Nur damit der Google-Knopf erscheint; die Tests fangen die Weiterleitung zu Google ab.
        GOOGLE_CLIENT_ID: "e2e-google-client-id",
        GOOGLE_CLIENT_SECRET: "e2e-google-client-secret",
        // Test-Hook und Benchmark auf der Board-Seite (nie im Live-Betrieb)
        E2E: "1",
        // Absolut: Der Standalone-Server wechselt beim Start sein Arbeitsverzeichnis
        ASSETS_DIR:
          process.env.ASSETS_DIR ?? path.resolve(import.meta.dirname, "../../.data/e2e-assets"),
      },
    },
  ],
});
