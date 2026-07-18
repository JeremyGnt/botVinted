import { afterEach, describe, expect, it, vi } from "vitest";
import type { CatalogItem, SavedSearch } from "@pga/contracts";
import { createCatalogProvider, itemMatchesSearch, normalizeSearchText, VintedPlaywrightProvider } from "./index";

afterEach(() => vi.unstubAllEnvs());

const search: SavedSearch = {
  id: "s1", ownerId: "u1", provider: "test", name: "Test", query: "merinos", includeTerms: ["uniqlo"],
  includeMode: "all", excludeTerms: ["taché"], market: "FR", enabled: true, archived: false, color: "#54D6B7",
  filters: { brands: [], sizes: ["M"], conditions: [], colors: [], materials: [], minPrice: 10, maxPrice: 30, currency: "EUR", providerSpecific: {} },
  baselineAt: null, lastPolledAt: null, nextPollAt: new Date().toISOString(), lastError: null, failureCount: 0,
  createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
};

const item: CatalogItem = {
  provider: "test", externalId: "1", market: "FR", title: "Pull laine mérinos", description: "Doux et propre",
  price: 24, currency: "EUR", url: "https://www.vinted.fr/", images: [], brand: "Uniqlo", size: "M",
  publishedAt: new Date().toISOString(), mediaCacheAllowed: true
};

describe("matching du provider", () => {
  it("normalise les accents et la casse", () => expect(normalizeSearchText("  MÉRINOS ")).toBe("merinos"));
  it("applique inclusions, exclusions et bornes", () => expect(itemMatchesSearch(item, search)).toBe(true));
  it("rejette une exclusion", () => expect(itemMatchesSearch({ ...item, description: "Légèrement taché" }, search)).toBe(false));

  it("reconnaît une taille Vinted composite", () => {
    expect(itemMatchesSearch({ ...item, size: "S / 36 / 8" }, { ...search, filters: { ...search.filters, sizes: ["36"] } })).toBe(true);
  });

  it("assimile tshirt et T-shirt", () => {
    expect(itemMatchesSearch({ ...item, title: "T-shirt neuf" }, { ...search, query: "tshirt", includeTerms: [] })).toBe(true);
  });

  it("exige la confirmation d’autorisation avant d’activer Vinted", () => {
    vi.stubEnv("CATALOG_PROVIDER", "vinted-playwright");
    vi.stubEnv("VINTED_AUTHORIZATION_CONFIRMED", "false");
    expect(() => createCatalogProvider()).toThrow(/VINTED_AUTHORIZATION_CONFIRMED=true/);
  });

  it("construit le provider Vinted sans lancer Chromium prématurément", async () => {
    vi.stubEnv("CATALOG_PROVIDER", "vinted-playwright");
    vi.stubEnv("VINTED_AUTHORIZATION_CONFIRMED", "true");
    const provider = createCatalogProvider();
    expect(provider).toBeInstanceOf(VintedPlaywrightProvider);
    await provider.close?.();
  });
});
