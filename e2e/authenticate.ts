import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";

export async function authenticate(page: Page): Promise<void> {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `e2e-${randomUUID()}` });
  await page.goto("/");
  await page.getByRole("button", { name: "Accès administrateur par code" }).click();
  await page.getByLabel("Code administrateur").fill("PGA-E2E0-TEST-ONLY");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.getByRole("navigation", { name: "Navigation principale" }).waitFor();
}
