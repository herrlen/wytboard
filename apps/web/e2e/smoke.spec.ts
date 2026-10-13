import { expect, test } from "@playwright/test";
import { APP_URL, MARKETING_URL } from "../playwright.config";

test("Marketing-Startseite", async ({ page }) => {
  await page.goto(`${MARKETING_URL}/`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("lieber machen als meeten");
});

test("App-Host leitet ohne Anmeldung zum Login", async ({ page }) => {
  await page.goto(`${APP_URL}/`);
  await expect(page.getByRole("heading", { name: "Anmelden" })).toBeVisible();
});

test("/app auf der Marketing-Domain leitet zur App-Domain", async ({ page }) => {
  await page.goto(`${MARKETING_URL}/app/login`);
  await expect(page).toHaveURL(`${APP_URL}/login`);
});

test("/health antwortet", async ({ request }) => {
  const response = await request.get(`${MARKETING_URL}/health`);
  expect(response.ok()).toBe(true);
  expect(await response.json()).toMatchObject({ status: "ok" });
});
