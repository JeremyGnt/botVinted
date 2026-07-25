import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("un nouveau compte démarre avec une bibliothèque vide", async ({ page }) => {
  const email = `ami-${randomUUID()}@example.test`;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `signup-${randomUUID()}` });
  await page.goto("/");

  await page.getByRole("tab", { name: "Créer un compte" }).click();
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Créer un mot de passe").fill("mot-de-passe-ami-123");
  await page.getByLabel("Confirmer le mot de passe").fill("mot-de-passe-ami-123");
  await page.getByRole("button", { name: "Créer mon compte" }).click();

  await expect(page.getByRole("navigation", { name: "Navigation principale" })).toBeVisible();
  await page.goto("/?tab=searches");
  await expect(page.getByRole("heading", { name: "Créez votre premier radar" })).toBeVisible();

  await page.getByRole("button", { name: "Réglages" }).click();
  await expect(page.getByText(email, { exact: true })).toBeVisible();
  await expect(page.getByText("Compte personnel · recherches privées", { exact: true })).toBeVisible();
});
