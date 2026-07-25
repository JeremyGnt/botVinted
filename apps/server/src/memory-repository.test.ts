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

    await repository.persistProviderItems(search, [item("1", "Nike"), item("2", "Adidas")], false);

    const feed = await repository.getFeed("owner", { range: "all", limit: 20 });
    expect(feed.items.map(({ brand }) => brand)).toEqual(["Nike"]);
  });

  it("mémorise la baseline sans afficher les offres antérieures dans le feed", async () => {
    const repository = new MemoryRepository();
    const input: CreateSearchInput = {
      name: "Nouvelles Nike",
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
    const item = (externalId: string): CatalogItem => ({
      provider: "test",
      externalId,
      market: "FR",
      title: `Sweat Nike ${externalId}`,
      description: "",
      price: 20,
      currency: "EUR",
      url: `https://www.vinted.fr/items/${externalId}`,
      images: [],
      brand: "Nike",
      size: "M",
      publishedAt: new Date().toISOString(),
      mediaCacheAllowed: false
    });

    await repository.persistProviderItems(search, [item("ancienne")], true);
    expect((await repository.getFeed("owner", { range: "all", limit: 20 })).items).toEqual([]);

    const baselineAt = new Date().toISOString();
    await repository.markPollSuccess(search, {
      ownerId: "owner",
      searchId: search.id,
      startedAt: baselineAt,
      completedAt: baselineAt,
      success: true,
      itemCount: 1,
      newCount: 0,
      latencyMs: 1
    }, 60, baselineAt);
    const initializedSearch = await repository.getSearch("owner", search.id);
    expect(initializedSearch?.baselineAt).toBe(baselineAt);

    await repository.persistProviderItems(initializedSearch!, [item("ancienne"), item("nouvelle")], false);
    const feed = await repository.getFeed("owner", { range: "all", limit: 20 });
    expect(feed.items.map(({ externalId }) => externalId)).toEqual(["nouvelle"]);
  });

  it("ne réinsère pas une annonce déjà oubliée par la rétention", async () => {
    const repository = new MemoryRepository();
    const search = await repository.createSearch("owner", {
      name: "Vestes",
      query: "",
      includeTerms: [],
      includeMode: "all",
      excludeTerms: [],
      market: "FR",
      enabled: true,
      color: "#54D6B7",
      filters: { brands: [], sizes: [], conditions: [], colors: [], materials: [], currency: "EUR", providerSpecific: {} }
    });
    const item: CatalogItem = {
      provider: "test",
      externalId: "déjà-vue",
      market: "FR",
      title: "Veste",
      description: "",
      price: 20,
      currency: "EUR",
      url: "https://www.vinted.fr/items/123-veste",
      images: [],
      publishedAt: new Date().toISOString(),
      mediaCacheAllowed: false
    };

    expect(await repository.persistProviderItems(search, [item], false)).toHaveLength(1);
    await repository.cleanup(-1);
    expect((await repository.getFeed("owner", { range: "all", limit: 20 })).items).toEqual([]);
    expect(await repository.persistProviderItems(search, [item], false)).toEqual([]);
  });
});

describe("suppression définitive des recherches", () => {
  it("supprime la recherche et ses correspondances sans autoriser un autre compte", async () => {
    const repository = new MemoryRepository();
    const search = await repository.createSearch("owner", {
      name: "Vestes",
      query: "",
      includeTerms: [],
      includeMode: "all",
      excludeTerms: [],
      market: "FR",
      enabled: true,
      color: "#54D6B7",
      filters: { brands: [], sizes: [], conditions: [], colors: [], materials: [], currency: "EUR", providerSpecific: {} }
    });
    await repository.persistProviderItems(search, [{
      provider: "test",
      externalId: "veste-1",
      market: "FR",
      title: "Veste",
      description: "",
      price: 20,
      currency: "EUR",
      url: "https://www.vinted.fr/items/veste-1",
      images: [],
      publishedAt: new Date().toISOString(),
      mediaCacheAllowed: false
    }], false);

    expect(await repository.deleteSearch("intrus", search.id)).toBe(false);
    expect(await repository.getSearch("owner", search.id)).not.toBeNull();

    expect(await repository.deleteSearch("owner", search.id)).toBe(true);
    expect(await repository.getSearch("owner", search.id)).toBeNull();
    expect(await repository.listSearches("owner")).toEqual([]);
    expect((await repository.getFeed("owner", { range: "all", limit: 20 })).items).toEqual([]);
    expect(await repository.deleteSearch("owner", search.id)).toBe(false);
  });
});
