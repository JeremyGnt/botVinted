import { expect, test } from "@playwright/test";
import { authenticate } from "./authenticate";

test("présente la connexion multi-compte sur iPhone", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Bienvenue sur VintBot" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Connexion" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByLabel("Adresse e-mail")).toHaveAttribute("autocomplete", "email");
  await expect(page).toHaveScreenshot("account-login.png", { animations: "disabled", maxDiffPixelRatio: 0.002 });
  await page.getByRole("tab", { name: "Créer un compte" }).click();
  await expect(page.getByRole("button", { name: "Créer mon compte" })).toBeVisible();
  await expect(page).toHaveScreenshot("account-signup.png", { animations: "disabled", maxDiffPixelRatio: 0.002 });
});

test("conserve le rendu des écrans principaux", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await authenticate(page);
  await expect(page.getByRole("navigation", { name: "Navigation principale" })).toBeVisible();
  await expect(page).toHaveScreenshot("feed.png", { animations: "disabled", maxDiffPixelRatio: 0.01 });

  await page.goto("/?tab=searches");
  await expect(page.getByRole("button", { name: "Recherches" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("group", { name: "Afficher les recherches" })).toBeVisible();
  await expect(page).toHaveScreenshot("searches.png", { animations: "disabled", maxDiffPixelRatio: 0.002 });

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

test("garde la navigation fixe pendant le scroll du feed", async ({ page }) => {
  await authenticate(page);

  const navigation = page.getByRole("navigation", { name: "Navigation principale" });
  const feed = page.locator(".app-content");
  await feed.evaluate((element) => {
    const spacer = document.createElement("div");
    spacer.style.height = "200vh";
    spacer.setAttribute("aria-hidden", "true");
    element.append(spacer);
  });

  const initialPosition = await navigation.boundingBox();
  await feed.evaluate((element) => element.scrollTo({ top: 600, behavior: "instant" }));
  await expect.poll(() => feed.evaluate((element) => element.scrollTop)).toBeGreaterThan(500);
  const scrolledPosition = await navigation.boundingBox();

  expect(initialPosition).not.toBeNull();
  expect(scrolledPosition).not.toBeNull();
  expect(scrolledPosition?.y).toBeCloseTo(initialPosition?.y ?? 0, 1);
  expect(scrolledPosition?.x).toBeCloseTo(initialPosition?.x ?? 0, 1);

  await page.getByRole("button", { name: "Remonter en haut du feed" }).click();
  await expect.poll(() => feed.evaluate((element) => element.scrollTop)).toBeLessThan(1);
});
