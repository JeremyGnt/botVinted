import { expect, test } from "@playwright/test";
import { authenticate } from "./authenticate";

test("conserve le rendu des écrans principaux", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await authenticate(page);
  await expect(page.getByRole("heading", { name: "Nouvelles pépites" })).toBeVisible();
  await expect(page).toHaveScreenshot("feed.png", { animations: "disabled", maxDiffPixelRatio: 0.01 });

  await page.getByRole("button", { name: "Recherches" }).click();
  await expect(page.getByRole("button", { name: "Recherches" })).toHaveAttribute("aria-current", "page");
  await expect(page).toHaveScreenshot("searches.png", { animations: "disabled", maxDiffPixelRatio: 0.01 });

  await page.getByRole("button", { name: "Ajouter" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page).toHaveScreenshot("search-sheet.png", { animations: "disabled", maxDiffPixelRatio: 0.01 });
});

test("restaure le viewport après la reprise de la PWA", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", { configurable: true, value: true });
  });
  await page.goto("/");

  const viewport = page.locator('meta[name="viewport"]');
  await expect(viewport).toHaveAttribute("content", /viewport-fit=cover/);
  const configuredViewport = await viewport.getAttribute("content");

  await viewport.evaluate((element) => element.setAttribute("content", "width=980"));
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));

  await expect(viewport).toHaveAttribute("content", configuredViewport!);
});
