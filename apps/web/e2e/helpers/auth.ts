import { expect, type Page } from "@playwright/test";
import { APP_URL, MAILPIT_URL } from "../../playwright.config";

interface MailpitSummary {
  ID: string;
  Created: string;
}

/** Wartet auf die neueste Mail an `to` seit `since` und gibt den ersten passenden Link zurück. */
export async function linkFromMail(to: string, pattern: RegExp, since: Date): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt++) {
    const res = await fetch(
      `${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`,
    );
    const { messages } = (await res.json()) as { messages: MailpitSummary[] };
    const fresh = messages.find((m) => new Date(m.Created) >= since);
    if (fresh) {
      const msg = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${fresh.ID}`)).json()) as {
        Text: string;
      };
      const link = msg.Text.match(pattern)?.[0];
      if (link) return link;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Keine Mail an ${to} mit ${pattern}`);
}

const escaped = APP_URL.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const MAGIC_LINK = new RegExp(`${escaped}/api/auth/magic-link/verify\\?\\S+`);
export const INVITE_LINK = new RegExp(`${escaped}/invite/\\S+`);

export function uniqueEmail(label: string): string {
  return `${label}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}@example.test`;
}

/** Meldet über den echten Magic-Link-Weg an (Mail kommt in Mailpit an). */
export async function signIn(page: Page, email: string, next?: string) {
  const since = new Date(Date.now() - 1000);
  await page.goto(`${APP_URL}/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  await page.getByLabel("E-Mail-Adresse").fill(email);
  await page.getByRole("button", { name: "Anmeldelink senden" }).click();
  await expect(page.getByRole("heading", { name: "Schau in dein Postfach" })).toBeVisible();
  await page.goto(await linkFromMail(email, MAGIC_LINK, since));
}
