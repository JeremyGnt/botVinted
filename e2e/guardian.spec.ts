import { expect, test, type Locator } from "@playwright/test";
import { authenticate } from "./authenticate";

function testImage(color: string, label: string) {
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000"><rect width="800" height="1000" fill="${color}"/><text x="400" y="520" text-anchor="middle" fill="white" font-size="96">${label}</text></svg>`)}`;
}

async function swipeLeft(carousel: Locator) {
  const box = await carousel.boundingBox();
  if (!box) throw new Error("Carrousel introuvable");
  const y = box.y + box.height / 2;
  const startX = box.x + box.width * 0.8;
  const endX = box.x + box.width * 0.2;
  await carousel.dispatchEvent("pointerdown", { pointerId: 7, pointerType: "mouse", isPrimary: true, clientX: startX, clientY: y, button: 0 });
  await carousel.dispatchEvent("pointermove", { pointerId: 7, pointerType: "mouse", isPrimary: true, clientX: (startX + endX) / 2, clientY: y });
  await carousel.dispatchEvent("pointermove", { pointerId: 7, pointerType: "mouse", isPrimary: true, clientX: endX, clientY: y });
  await carousel.dispatchEvent("pointerup", { pointerId: 7, pointerType: "mouse", isPrimary: true, clientX: endX, clientY: y, button: 0 });
}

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
  const createdSearch = page.locator(".search-card").filter({ hasText: searchName });
  await createdSearch.getByRole("button", { name: `Actions pour ${searchName}` }).click();
  await createdSearch.getByRole("menuitem", { name: "Copier le lien" }).click();
  await expect(page.getByText("Lien Vinted copié", { exact: true })).toBeVisible();

  await createdSearch.getByRole("button", { name: `Désactiver le radar ${searchName}` }).click();
  await expect(createdSearch).toBeHidden();
  await page.getByRole("button", { name: /^Off / }).click();
  await expect(createdSearch).toBeVisible();
  await createdSearch.getByRole("button", { name: `Activer le radar ${searchName}` }).click();
  await expect(createdSearch).toBeHidden();
  await page.getByRole("button", { name: /^On / }).click();
  await expect(createdSearch).toBeVisible();

  await createdSearch.getByRole("button", { name: `Actions pour ${searchName}` }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await createdSearch.getByRole("menuitem", { name: "Supprimer" }).click();
  await expect(createdSearch).toBeHidden();
});

test("permet de swiper les photos dans le feed puis dans le détail", async ({ page }) => {
  const now = new Date().toISOString();
  const galleryImages = [
    { url: testImage("#2166f3", "1"), alt: "Photo 1" },
    { url: testImage("#8d4de8", "2"), alt: "Photo 2" },
    { url: testImage("#e04f5f", "3"), alt: "Photo 3" }
  ];
  const item = {
    id: "carousel-item",
    provider: "e2e-fixture",
    externalId: "carousel-item",
    market: "FR",
    title: "Veste avec trois photos",
    description: "Une annonce de test",
    price: 42,
    currency: "EUR",
    url: "https://www.vinted.fr/items/123456-veste",
    images: [galleryImages[0]],
    brand: "Test",
    size: "M",
    condition: "very_good",
    publishedAt: now,
    firstSeenAt: now,
    mediaCacheAllowed: false,
    metadata: {},
    isRead: true,
    isNew: false,
    searches: [{ id: "e2e-search", name: "Vestes & pépites", color: "#54D6B7" }]
  };
  await page.route("**/api/feed?**", (route) => route.fulfill({ json: { items: [item], nextCursor: null } }));
  await page.route("**/api/items/carousel-item**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname.endsWith("/seller")) {
      return route.fulfill({ json: { sellerName: "vendeuse_test", sellerRating: 4.9, sellerReviewCount: 12 } });
    }
    if (pathname.endsWith("/gallery")) {
      await new Promise((resolve) => setTimeout(resolve, 700));
      return route.fulfill({ json: { images: galleryImages } });
    }
    if (pathname.endsWith("/read")) return route.fulfill({ json: { ok: true, read: true } });
    return route.fulfill({ json: item });
  });

  await authenticate(page);
  const feedCarousel = page.locator(".feed-card .carousel");
  await expect(feedCarousel.locator("img")).toHaveCount(1);
  await swipeLeft(feedCarousel);
  await expect(feedCarousel.locator("img")).toHaveCount(3);
  await expect.poll(() => feedCarousel.evaluate((element) => element.scrollLeft / element.clientWidth)).toBeGreaterThan(0.8);
  await expect(page.locator(".feed-card .carousel-dots span").nth(1)).toHaveClass(/active/);

  await page.getByRole("button", { name: `Ouvrir l’annonce ${item.title}` }).click();
  const detailCarousel = page.locator(".detail-page .carousel");
  await expect(detailCarousel.locator("img")).toHaveCount(3);
  await swipeLeft(detailCarousel);
  await expect.poll(() => detailCarousel.evaluate((element) => element.scrollLeft / element.clientWidth)).toBeGreaterThan(0.8);
  await expect(page.locator(".detail-page .carousel-dots span").nth(1)).toHaveClass(/active/);
});

test("restaure la position du feed après un retour depuis une annonce", async ({ page }) => {
  const now = new Date().toISOString();
  const items = Array.from({ length: 6 }, (_, index) => ({
    id: `scroll-item-${index}`,
    provider: "e2e-fixture",
    externalId: `scroll-item-${index}`,
    market: "FR",
    title: `Annonce scroll ${index + 1}`,
    description: "Une annonce utilisée pour vérifier la restauration du feed",
    price: 20 + index,
    currency: "EUR",
    url: `https://www.vinted.fr/items/${index + 1}`,
    images: [{ url: testImage(index % 2 ? "#8d4de8" : "#2166f3", String(index + 1)), alt: `Photo ${index + 1}` }],
    brand: "Test",
    size: "M",
    condition: "very_good",
    publishedAt: now,
    firstSeenAt: now,
    mediaCacheAllowed: false,
    metadata: { galleryFetchedAt: now },
    isRead: true,
    isNew: false,
    searches: [{ id: "e2e-search", name: "Test scroll", color: "#54D6B7" }]
  }));
  await page.route("**/api/feed?**", (route) => route.fulfill({ json: { items, nextCursor: null } }));
  await page.route("**/api/items/scroll-item-*", (route) => {
    const id = new URL(route.request().url()).pathname.split("/")[3];
    const item = items.find((candidate) => candidate.id === id);
    return route.fulfill({ json: item });
  });

  await authenticate(page);
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
  await expect(page.locator(".feed-card").first()).toHaveCSS("opacity", "1");

  const feed = page.locator(".app-content");
  await feed.evaluate((element) => element.scrollTo({ top: 650, behavior: "instant" }));
  await expect.poll(() => feed.evaluate((element) => element.scrollTop)).toBeGreaterThan(600);
  const scrollTop = await feed.evaluate((element) => element.scrollTop);

  await page.getByRole("button", { name: "Ouvrir l’annonce Annonce scroll 2" }).dispatchEvent("click");
  await expect(page.locator(".detail-page")).toBeVisible();
  await page.getByRole("button", { name: "Retour" }).click();
  await expect(feed).toBeVisible();
  await expect.poll(() => feed.evaluate((element) => element.scrollTop)).toBeCloseTo(scrollTop, 0);
});
