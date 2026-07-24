import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";

export async function authenticate(page: Page): Promise<void> {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `e2e-${randomUUID()}` });
  await page.goto("/");
  await page.getByLabel("Code d’accès PGA").fill("PGA-E2E0-TEST-ONLY");
  await page.getByRole("button", { name: "Continuer" }).click();
}
