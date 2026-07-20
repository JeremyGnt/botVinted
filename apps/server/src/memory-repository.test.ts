import { describe, expect, it } from "vitest";
import type { CatalogItem, CreateSearchInput } from "@pga/contracts";
import { MemoryRepository } from "./memory-repository";

describe("filtrage défensif du feed", () => {
  it("masque une correspondance persistée qui ne respecte pas la marque Vinted", async () => {
    const repository = new MemoryRepository();
    const input: CreateSearchInput = {
      name: "Nike uniquement",
      query: "",
      includeTerms: [],
      includeMode: "all",
      excludeTerms: [],
      market: "FR",
      enabled: true,
      color: "#54D6B7",
      filters: {
        category: "79",
        brands: ["53"],
        sizes: [],
        conditions: [],
        colors: [],
        materials: [],
        currency: "EUR",
        providerSpecific: { brandLabels: { "53": "Nike" } }
      }
    };
    const search = await repository.createSearch("owner", input);
    const item = (externalId: string, brand: string): CatalogItem => ({
      provider: "test",
      externalId,
      market: "FR",
      title: `Sweat ${brand}`,
      description: "",
      price: 20,
      currency: "EUR",
      url: `https://www.vinted.fr/items/${externalId}`,
      images: [],
      brand,
      size: "M",
      publishedAt: new Date().toISOString(),
      mediaCacheAllowed: false
    });

    await repository.persistProviderItems(search, [item("1", "Nike"), item("2", "Adidas")], true);

    const feed = await repository.getFeed("owner", { range: "all", limit: 20 });
    expect(feed.items.map(({ brand }) => brand)).toEqual(["Nike"]);
  });
});
