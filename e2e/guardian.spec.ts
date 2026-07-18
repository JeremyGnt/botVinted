import { expect, test } from "@playwright/test";
import { authenticate } from "./authenticate";

test("affiche le radar et permet de créer une recherche", async ({ page }, testInfo) => {
  const searchName = `Mérinos sous 40 € · ${testInfo.project.name}`;
  await authenticate(page);
  await expect(page.getByRole("heading", { name: "Nouvelles pépites" })).toBeVisible();
  await page.getByRole("button", { name: "Recherches" }).click();
  await expect(page.getByRole("button", { name: "Recherches" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Ajouter" }).click();
  await page.getByLabel("Nom du radar").fill(searchName);
  await page.getByLabel("Recherche principale").fill("mérinos");
  await page.getByRole("button", { name: "Créer le radar" }).click();
  await expect(page.getByText(searchName, { exact: true })).toBeVisible();
});
