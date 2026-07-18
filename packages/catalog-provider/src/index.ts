import type {
  CatalogItem,
  FilterDefinition,
  ProviderHealth,
  ProviderSearchResult,
  SavedSearch
} from "@pga/contracts";

export interface CatalogProvider {
  readonly name: string;
  healthCheck(): Promise<ProviderHealth>;
  getFilterDefinitions(market: string): Promise<FilterDefinition[]>;
  baseline(search: SavedSearch): Promise<ProviderSearchResult>;
  search(search: SavedSearch, cursor?: string): Promise<ProviderSearchResult>;
}

const filterDefinitions: FilterDefinition[] = [
  {
    key: "category", label: "Catégorie", type: "single", options: [
      { value: "women", label: "Femme" }, { value: "men", label: "Homme" },
      { value: "kids", label: "Enfant" }, { value: "home", label: "Maison" },
      { value: "electronics", label: "Électronique" }, { value: "collectibles", label: "Loisirs & collections" }
    ]
  },
  {
    key: "brands", label: "Marques", type: "multi", options: [
      "Arc'teryx", "Carhartt", "Lacoste", "Levi's", "New Balance", "Nike", "Patagonia", "Salomon", "Uniqlo"
    ].map((value) => ({ value, label: value }))
  },
  {
    key: "sizes", label: "Tailles", type: "multi", options: ["XS", "S", "M", "L", "XL", "38", "39", "40", "41", "42", "43", "44"]
      .map((value) => ({ value, label: value }))
  },
  {
    key: "conditions", label: "État", type: "multi", options: [
      { value: "new", label: "Neuf avec étiquette" }, { value: "very_good", label: "Très bon état" },
      { value: "good", label: "Bon état" }, { value: "satisfactory", label: "Satisfaisant" }
    ]
  },
  {
    key: "colors", label: "Couleurs", type: "multi", options: ["Noir", "Blanc", "Bleu", "Vert", "Beige", "Gris", "Rouge"]
      .map((value) => ({ value, label: value }))
  },
  {
    key: "materials", label: "Matières", type: "multi", options: ["Coton", "Laine", "Lin", "Cuir", "Polyester", "Nylon"]
      .map((value) => ({ value, label: value }))
  },
  { key: "pattern", label: "Motif", type: "text" },
  { key: "minPrice", label: "Prix min.", type: "number", unit: "€" },
  { key: "maxPrice", label: "Prix max.", type: "number", unit: "€" },
  {
    key: "sellerCountry", label: "Pays vendeur", type: "single", options: [
      { value: "FR", label: "France" }, { value: "BE", label: "Belgique" },
      { value: "ES", label: "Espagne" }, { value: "IT", label: "Italie" }, { value: "NL", label: "Pays-Bas" }
    ]
  }
];

const templates = [
  { id: "base-1", title: "Veste technique bleu nuit", brand: "Patagonia", size: "M", price: 72, color: "Bleu", image: "jacket" },
  { id: "base-2", title: "Sneakers rétro impeccables", brand: "New Balance", size: "42", price: 54, color: "Gris", image: "sneakers" },
  { id: "base-3", title: "Surchemise workwear", brand: "Carhartt", size: "L", price: 46, color: "Beige", image: "shirt" },
  { id: "new-1", title: "Polaire ultra légère", brand: "Arc'teryx", size: "M", price: 88, color: "Noir", image: "fleece" },
  { id: "new-2", title: "XT-6 trail édition sable", brand: "Salomon", size: "42", price: 95, color: "Beige", image: "trail" },
  { id: "new-3", title: "Pull laine mérinos", brand: "Uniqlo", size: "M", price: 24, color: "Vert", image: "sweater" },
  { id: "new-4", title: "Veste Harrington vintage", brand: "Lacoste", size: "L", price: 64, color: "Bleu", image: "harrington" },
  { id: "late-1", title: "501 denim brut", brand: "Levi's", size: "40", price: 38, color: "Bleu", image: "denim" }
] as const;

export function normalizeSearchText(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr-FR").trim();
}

export function itemMatchesSearch(item: CatalogItem, search: SavedSearch): boolean {
  const haystack = normalizeSearchText([item.title, item.description, item.brand, item.size, item.color].filter(Boolean).join(" "));
  const query = normalizeSearchText(search.query);
  if (query && !query.split(/\s+/).every((part) => haystack.includes(part))) return false;
  const inclusions = search.includeTerms.map(normalizeSearchText).filter(Boolean);
  const includeOk = inclusions.length === 0 || (search.includeMode === "all"
    ? inclusions.every((term) => haystack.includes(term))
    : inclusions.some((term) => haystack.includes(term)));
  if (!includeOk || search.excludeTerms.map(normalizeSearchText).some((term) => haystack.includes(term))) return false;
  const { brands, sizes, colors, conditions, minPrice, maxPrice, sellerCountry } = search.filters;
  if (brands.length && (!item.brand || !brands.includes(item.brand))) return false;
  if (sizes.length && (!item.size || !sizes.includes(item.size))) return false;
  if (colors.length && (!item.color || !colors.includes(item.color))) return false;
  if (conditions.length && (!item.condition || !conditions.includes(item.condition))) return false;
  if (sellerCountry && item.sellerCountry !== sellerCountry) return false;
  if (minPrice !== undefined && item.price < minPrice) return false;
  if (maxPrice !== undefined && item.price > maxPrice) return false;
  return true;
}

export class MockCatalogProvider implements CatalogProvider {
  readonly name = "mock";
  private pollCounts = new Map<string, number>();
  private readonly failSometimes: boolean;
  private readonly now: () => Date;

  constructor(options: { failSometimes?: boolean; now?: () => Date } = {}) {
    this.failSometimes = options.failSometimes ?? false;
    this.now = options.now ?? (() => new Date());
  }

  async healthCheck(): Promise<ProviderHealth> {
    const started = performance.now();
    return { ok: true, name: this.name, latencyMs: Math.max(1, Math.round(performance.now() - started)) };
  }

  async getFilterDefinitions(): Promise<FilterDefinition[]> {
    return filterDefinitions;
  }

  private makeItem(template: typeof templates[number], publishedAt: Date): CatalogItem {
    return {
      provider: this.name,
      externalId: template.id,
      market: "FR",
      title: template.title,
      description: `${template.title} ${template.brand}, soigneusement vérifié par le provider de démonstration.`,
      price: template.price,
      currency: "EUR",
      url: "https://www.vinted.fr/",
      images: [
        { url: `/mock/${template.image}.svg`, alt: template.title, width: 900, height: 1100 },
        { url: `/mock/${template.image}-detail.svg`, alt: `${template.title}, détail`, width: 900, height: 1100 }
      ],
      brand: template.brand,
      size: template.size,
      condition: template.id.startsWith("new") ? "very_good" : "good",
      color: template.color,
      sellerName: `guardian_${template.id.replace(/\W/g, "")}`,
      sellerCountry: "FR",
      publishedAt: publishedAt.toISOString(),
      mediaCacheAllowed: true,
      metadata: { demo: true }
    };
  }

  async baseline(search: SavedSearch): Promise<ProviderSearchResult> {
    const now = this.now().getTime();
    const items = templates.slice(0, 3).map((item, index) => this.makeItem(item, new Date(now - (index + 2) * 60_000)))
      .filter((item) => itemMatchesSearch(item, search));
    return { items, fetchedAt: this.now().toISOString(), cursor: "baseline" };
  }

  async search(search: SavedSearch): Promise<ProviderSearchResult> {
    const count = (this.pollCounts.get(search.id) ?? 0) + 1;
    this.pollCounts.set(search.id, count);
    if (this.failSometimes && count % 7 === 0) throw new Error("Panne temporaire simulée du provider");
    const now = this.now().getTime();
    const baseline = templates.slice(0, 3).map((item, index) => this.makeItem(item, new Date(now - (index + 4) * 60_000)));
    const revealCount = Math.min(4, count);
    const revealed = templates.slice(3, 3 + revealCount).map((item, index) =>
      this.makeItem(item, new Date(now - Math.max(0, revealCount - index - 1) * 8_000))
    );
    if (count >= 4) revealed.push(this.makeItem(templates[7], new Date(now - 70_000)));
    const items = [...revealed.reverse(), ...baseline].filter((item) => itemMatchesSearch(item, search));
    return { items, fetchedAt: this.now().toISOString(), cursor: `poll-${count}` };
  }
}

export function createCatalogProvider(): CatalogProvider {
  return new MockCatalogProvider({ failSometimes: process.env.MOCK_FAILURES === "true" });
}
