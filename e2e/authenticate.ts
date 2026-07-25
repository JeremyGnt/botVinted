import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";

export async function authenticate(page: Page): Promise<void> {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `e2e-${randomUUID()}` });
  await page.goto("/");
  await page.getByLabel("Adresse e-mail").fill("admin@vintbot.test");
  await page.locator('input[autocomplete="current-password"]').fill("Admin1234.");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.getByRole("navigation", { name: "Navigation principale" }).waitFor();
}
