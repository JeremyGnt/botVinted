import { afterEach, describe, expect, it, vi } from "vitest";
import type { CatalogItem, SavedSearch } from "@pga/contracts";
import { buildVintedFilterCatalog, buildVintedSearchUrl, createCatalogProvider, extractVintedGalleryImages, itemMatchesSearch, normalizeSearchText, VintedPlaywrightProvider } from "./index";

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

  it("applique les libellés associés aux identifiants de marque Vinted", () => {
    const vintedSearch = {
      ...search,
      includeTerms: [],
      filters: {
        ...search.filters,
        brands: ["53"],
        providerSpecific: { brandLabels: { "53": "Nike" } }
      }
    };
    expect(itemMatchesSearch({ ...item, brand: "Nike" }, vintedSearch)).toBe(true);
    expect(itemMatchesSearch({ ...item, brand: "Adidas" }, vintedSearch)).toBe(false);
  });

  it("applique les libellés composites associés aux identifiants de taille Vinted", () => {
    const vintedSearch = {
      ...search,
      filters: {
        ...search.filters,
        sizes: ["5"],
        providerSpecific: { sizeLabels: { "5": "M / 38 / 10" } }
      }
    };
    expect(itemMatchesSearch({ ...item, size: "M" }, vintedSearch)).toBe(true);
    expect(itemMatchesSearch({ ...item, size: "L" }, vintedSearch)).toBe(false);
  });

  it("ne rejette pas une carte Vinted qui omet un filtre déjà appliqué par l’URL", () => {
    const vintedSearch = {
      ...search,
      query: "",
      includeTerms: [],
      filters: {
        ...search.filters,
        brands: ["53"],
        sizes: ["5"],
        conditions: ["very_good"],
        providerSpecific: {
          brandLabels: { "53": "Nike" },
          sizeLabels: { "5": "M / 38 / 10" }
        }
      }
    };
    expect(itemMatchesSearch({
      ...item,
      brand: undefined,
      // Anciennes cartes électroniques plaçaient l’état dans le champ taille.
      size: "Très bon état",
      condition: undefined
    }, vintedSearch)).toBe(true);
  });

  it("assimile tshirt et T-shirt", () => {
    expect(itemMatchesSearch({ ...item, title: "T-shirt neuf" }, { ...search, query: "tshirt", includeTerms: [] })).toBe(true);
  });

  it("conserve toute la hiérarchie et les libellés reçus de Vinted", () => {
    const definitions = buildVintedFilterCatalog({
      catalogs: [{ id: 1, title: "Femmes", catalogs: [{ id: 2, title: "Vêtements", catalogs: [{ id: 3, title: "Manteaux" }] }] }],
      sizeGroups: { size_groups: [{ id: 4, caption: "Taille", description: "Tailles", sizes: [{ id: 5, title: "M / 38 / 10" }] }] },
      colors: { colors: [{ id: 1, title: "Noir", hex: "000000" }] }
    }, "2026-07-19T00:00:00.000Z");
    expect(definitions.categories).toEqual([
      { value: "1", label: "Femmes", parent: undefined, path: ["Femmes"], depth: 0, hasChildren: true },
      { value: "2", label: "Vêtements", parent: "1", path: ["Femmes", "Vêtements"], depth: 1, hasChildren: true },
      { value: "3", label: "Manteaux", parent: "2", path: ["Femmes", "Vêtements", "Manteaux"], depth: 2, hasChildren: false }
    ]);
    expect(definitions.sizeGroups[0]?.options).toEqual([{ value: "5", label: "M / 38 / 10" }]);
    expect(definitions.conditions.map(({ label }) => label)).toEqual([
      "Neuf avec étiquette", "Neuf sans étiquette", "Très bon état", "Bon état", "Satisfaisant"
    ]);
    expect(definitions.colors).toEqual([{ value: "1", label: "Noir", hex: "#000000" }]);
  });

  it("traduit les états et les prix dans les paramètres natifs Vinted", () => {
    const url = new URL(buildVintedSearchUrl({
      ...search,
      includeTerms: ["filtre non Vinted"],
      query: "veste Nike",
      filters: { ...search.filters, category: "79", brands: ["53"], sizes: ["5"], colors: ["1"], conditions: ["new_without_tags", "very_good"] }
    }));
    expect(url.searchParams.get("search_text")).toBe("veste Nike");
    expect(url.searchParams.getAll("status_ids[]")).toEqual(["1", "2"]);
    expect(url.searchParams.get("price_from")).toBe("10");
    expect(url.searchParams.get("price_to")).toBe("30");
    expect(url.searchParams.getAll("catalog[]")).toEqual(["79"]);
    expect(url.searchParams.getAll("brand_ids[]")).toEqual(["53"]);
    expect(url.searchParams.getAll("size_ids[]")).toEqual(["5"]);
    expect(url.searchParams.getAll("color_ids[]")).toEqual(["1"]);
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

  it("ne bloque pas la recherche interactive de marques derrière une collecte", async () => {
    const provider = new VintedPlaywrightProvider({ navigationTimeoutMs: 7_000 });
    let finishCollection!: (value: { cards: [] }) => void;
    const collection = new Promise<{ cards: [] }>((resolve) => { finishCollection = resolve; });
    const helperRequest = vi.fn(async (type: string, payload: object, timeoutMs: number) => {
      if (type === "collect") return collection;
      if (type === "brands") {
        expect(payload).toEqual({ keyword: "Nike", navigationTimeoutMs: 7_000 });
        expect(timeoutMs).toBe(17_000);
        return { brands: [{ id: 53, title: "Nike", slug: "nike", item_count: 50_000_000 }] };
      }
      throw new Error(`Commande inattendue : ${type}`);
    });
    Object.assign(provider, { helperRequest });

    const polling = provider.search({ ...search, query: "", includeTerms: [], filters: { ...search.filters, sizes: [] } });
    await vi.waitFor(() => expect(helperRequest).toHaveBeenCalledWith("collect", expect.anything(), expect.any(Number)));

    await expect(provider.searchBrands("FR", " Nike ")).resolves.toEqual([
      { value: "53", label: "Nike", slug: "nike", itemCount: 50_000_000 }
    ]);
    expect(helperRequest).toHaveBeenCalledTimes(2);

    finishCollection({ cards: [] });
    await polling;
  });

  it("regroupe deux recherches de marques identiques en cours", async () => {
    const provider = new VintedPlaywrightProvider({ navigationTimeoutMs: 5_000 });
    type BrandResponse = { brands: Array<{ id: number; title: string; slug: string; item_count: number }> };
    let finishBrands!: (value: BrandResponse) => void;
    const brands = new Promise<BrandResponse>((resolve) => { finishBrands = resolve; });
    const helperRequest = vi.fn(() => brands);
    Object.assign(provider, { helperRequest });

    const first = provider.searchBrands("FR", "Nike");
    const second = provider.searchBrands("FR", "nike");
    expect(helperRequest).toHaveBeenCalledTimes(1);

    finishBrands({ brands: [{ id: 53, title: "Nike", slug: "nike", item_count: 50_000_000 }] });
    await expect(Promise.all([first, second])).resolves.toEqual([
      [{ value: "53", label: "Nike", slug: "nike", itemCount: 50_000_000 }],
      [{ value: "53", label: "Nike", slug: "nike", itemCount: 50_000_000 }]
    ]);
  });

  it("extrait toutes les photos de la galerie sérialisée d’une annonce", () => {
    const html = String.raw`<script>self.__next_f.push([1,"{\"data\":{\"name\":\"gallery\",\"data\":{\"item_id\":123,\"photos\":[{\"image_no\":2,\"width\":600,\"height\":800,\"url\":\"https://images1.vinted.net/t/photo-2/f800/image.webp?s=two\",\"thumbnails\":[]},{\"image_no\":1,\"width\":800,\"height\":600,\"url\":\"https://images1.vinted.net/t/photo-1/f800/image.webp?s=one\",\"thumbnails\":[]}]}}}"])</script>`;
    expect(extractVintedGalleryImages(html, "123", "Veste test")).toEqual([
      { url: "https://images1.vinted.net/t/photo-1/f800/image.webp?s=one", width: 800, height: 600, alt: "Veste test" },
      { url: "https://images1.vinted.net/t/photo-2/f800/image.webp?s=two", width: 600, height: 800, alt: "Veste test" }
    ]);
  });
});
