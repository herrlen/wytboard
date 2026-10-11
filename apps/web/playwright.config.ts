import { defineConfig, devices } from "@playwright/test";

// Eigener Port, damit lokal laufende Dienste auf 3000 nicht stören.
export const PORT = Number(process.env.E2E_PORT ?? 3100);
export const MARKETING_URL = `http://localhost:${PORT}`;
export const APP_URL = `http://app.localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: { trace: "on-first-retry" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "pnpm start",
    url: `${MARKETING_URL}/health`,
    reuseExistingServer: false,
    // HOSTNAME 0.0.0.0 wie im Container; mit 127.0.0.1 hält Next den Rewrite für extern (Schleife).
    env: { PORT: String(PORT), HOSTNAME: "0.0.0.0", APP_URL, MARKETING_URL },
  },
});
