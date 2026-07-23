import { expect, test } from "@playwright/test";
import { authenticate } from "./authenticate";

test("affiche le radar et permet de créer une recherche", async ({ page }, testInfo) => {
  const searchName = `Mérinos sous 40 € · ${testInfo.project.name}`;
  await authenticate(page);
  await expect(page.getByRole("navigation", { name: "Navigation principale" })).toBeVisible();
  await page.goto("/?tab=searches");
  await expect(page.getByRole("button", { name: "Recherches" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Ajouter" }).click();
  await page.getByLabel("Nom de ton alerte").fill(searchName);
  await page.getByRole("button", { name: "Continuer" }).click();
  await page.getByRole("button", { name: "Femmes", exact: true }).click();
  await page.getByRole("button", { name: "Vêtements", exact: true }).click();
  await page.getByRole("button", { name: "Pulls et sweats", exact: true }).click();
  await page.getByRole("button", { name: "Continuer" }).click();
  for (let step = 0; step < 5; step += 1) await page.getByRole("button", { name: "Passer" }).click();
  await page.getByLabel("Mots-clés").fill("mérinos");
  await page.getByRole("button", { name: "Continuer" }).click();
  await page.getByRole("button", { name: "Créer l’alerte" }).click();
  await expect(page.getByText(searchName, { exact: true })).toBeVisible();
  await page.locator(".search-card").filter({ hasText: searchName }).getByRole("button", { name: "Copier le lien" }).click();
  await expect(page.getByText("Lien Vinted copié", { exact: true })).toBeVisible();
});
