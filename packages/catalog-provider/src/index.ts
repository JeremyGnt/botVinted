import type {
  CatalogItem,
  FilterDefinition,
  ProviderHealth,
  ProviderSearchResult,
  SavedSearch
} from "@pga/contracts";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";

export interface CatalogProvider {
  readonly name: string;
  healthCheck(): Promise<ProviderHealth>;
  getFilterDefinitions(market: string): Promise<FilterDefinition[]>;
  baseline(search: SavedSearch): Promise<ProviderSearchResult>;
  search(search: SavedSearch, cursor?: string): Promise<ProviderSearchResult>;
  close?(): Promise<void>;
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

const VINTED_ORIGIN = "https://www.vinted.fr";
const MIN_VINTED_INTERVAL_MS = 20_000;

interface RawVintedCard {
  href: string;
  text: string;
  title: string;
  brand?: string;
  size?: string;
  condition?: string;
  imageUrl?: string;
  imageAlt?: string;
  priceText: string;
}

export interface VintedPlaywrightProviderOptions {
  headless?: boolean;
  minIntervalMs?: number;
  navigationTimeoutMs?: number;
  maxItems?: number;
  nodeExecutable?: string;
  now?: () => Date;
}

interface HelperResponse {
  id: number;
  ok: boolean;
  result?: unknown;
  error?: string;
}

interface PendingHelperRequest {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parsePrice(value: string): number | null {
  const match = value.replace(/\u00a0/g, " ").match(/(\d[\d\s.,]*)\s*€/);
  if (!match?.[1]) return null;
  const compact = match[1].replace(/\s/g, "");
  const lastComma = compact.lastIndexOf(",");
  const lastDot = compact.lastIndexOf(".");
  const decimalIndex = Math.max(lastComma, lastDot);
  const normalized = decimalIndex < 0
    ? compact
    : `${compact.slice(0, decimalIndex).replace(/[.,]/g, "")}.${compact.slice(decimalIndex + 1)}`;
  const price = Number.parseFloat(normalized);
  return Number.isFinite(price) ? price : null;
}

function itemIdFromHref(href: string): string | null {
  try {
    const url = new URL(href, VINTED_ORIGIN);
    if (url.origin !== VINTED_ORIGIN) return null;
    return url.pathname.match(/^\/items\/(\d+)/)?.[1] ?? null;
  } catch {
    return null;
  }
}

function titleFromCard(card: RawVintedCard, href: string): string {
  const imageTitle = card.imageAlt?.split("|")[0]?.split(/,\s*marque\s*:/i)[0]?.trim();
  if (imageTitle && imageTitle.toLocaleLowerCase("fr-FR") !== card.brand?.toLocaleLowerCase("fr-FR")) return imageTitle;
  const slug = new URL(href).pathname.replace(/^\/items\/\d+-?/, "").replace(/-/g, " ").trim();
  if (slug && slug.toLocaleLowerCase("fr-FR") !== card.brand?.toLocaleLowerCase("fr-FR")) return slug;
  const explicit = card.title.trim();
  return explicit || slug || `Annonce Vinted ${itemIdFromHref(href) ?? ""}`.trim();
}

function optionalText(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed || undefined;
}

function httpUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value, VINTED_ORIGIN);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function normalizeCondition(value: string | undefined): string | undefined {
  const condition = normalizeSearchText(value ?? "");
  if (condition.includes("neuf avec etiquette")) return "new";
  if (condition.includes("neuf sans etiquette") || condition.includes("tres bon etat")) return "very_good";
  if (condition.includes("bon etat")) return "good";
  if (condition.includes("satisfaisant")) return "satisfactory";
  return undefined;
}

export class VintedPlaywrightProvider implements CatalogProvider {
  readonly name = "vinted-playwright";
  private readonly headless: boolean;
  private readonly minIntervalMs: number;
  private readonly navigationTimeoutMs: number;
  private readonly maxItems: number;
  private readonly nodeExecutable: string;
  private readonly now: () => Date;
  private helperPromise: Promise<ChildProcessWithoutNullStreams> | null = null;
  private helperProcess: ChildProcessWithoutNullStreams | null = null;
  private helperRequestId = 0;
  private readonly pendingRequests = new Map<number, PendingHelperRequest>();
  private readonly helperErrors: string[] = [];
  private queue: Promise<void> = Promise.resolve();
  private lastNavigationAt = 0;
  private closing = false;

  constructor(options: VintedPlaywrightProviderOptions = {}) {
    this.headless = options.headless ?? true;
    this.minIntervalMs = Math.max(MIN_VINTED_INTERVAL_MS, options.minIntervalMs ?? MIN_VINTED_INTERVAL_MS);
    this.navigationTimeoutMs = Math.max(5_000, options.navigationTimeoutMs ?? 25_000);
    this.maxItems = Math.min(100, Math.max(1, options.maxItems ?? 40));
    this.nodeExecutable = options.nodeExecutable ?? process.env.VINTED_NODE_EXECUTABLE ?? "node";
    this.now = options.now ?? (() => new Date());
  }

  async healthCheck(): Promise<ProviderHealth> {
    const started = performance.now();
    try {
      const result = await this.helperRequest<{ connected: boolean }>("health", {}, 15_000);
      return {
        ok: result.connected,
        name: this.name,
        latencyMs: Math.max(1, Math.round(performance.now() - started))
      };
    } catch (error) {
      return {
        ok: false,
        name: this.name,
        latencyMs: Math.max(1, Math.round(performance.now() - started)),
        message: error instanceof Error ? error.message : "Chromium indisponible"
      };
    }
  }

  async getFilterDefinitions(): Promise<FilterDefinition[]> {
    return filterDefinitions;
  }

  async baseline(search: SavedSearch): Promise<ProviderSearchResult> {
    return this.collect(search);
  }

  async search(search: SavedSearch): Promise<ProviderSearchResult> {
    return this.collect(search);
  }

  async close(): Promise<void> {
    await this.queue.catch(() => undefined);
    if (this.helperPromise) {
      await this.helperRequest("close", {}, 10_000).catch(() => undefined);
    }
    this.closing = true;
    if (this.helperProcess?.exitCode === null) this.helperProcess.kill();
    this.helperProcess = null;
    this.helperPromise = null;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.catch(() => undefined).then(task);
    this.queue = result.then(() => undefined, () => undefined);
    return result;
  }

  private async collect(search: SavedSearch): Promise<ProviderSearchResult> {
    if (search.market !== "FR") throw new Error(`Marché Vinted non pris en charge : ${search.market}`);
    return this.enqueue(async () => {
      const waitMs = this.lastNavigationAt + this.minIntervalMs - Date.now();
      if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
      this.lastNavigationAt = Date.now();
      return this.navigateAndExtract(search);
    });
  }

  private searchUrl(search: SavedSearch): string {
    const url = new URL("/catalog", VINTED_ORIGIN);
    const allTerms = search.includeMode === "all" ? search.includeTerms : [];
    const searchText = [search.query, ...allTerms].map((part) => part.trim()).filter(Boolean).join(" ");
    if (searchText) url.searchParams.set("search_text", searchText);
    url.searchParams.set("order", "newest_first");
    if (search.filters.minPrice !== undefined) url.searchParams.set("price_from", String(search.filters.minPrice));
    if (search.filters.maxPrice !== undefined) url.searchParams.set("price_to", String(search.filters.maxPrice));
    url.searchParams.set("currency", search.filters.currency || "EUR");
    return url.toString();
  }

  private async navigateAndExtract(search: SavedSearch): Promise<ProviderSearchResult> {
    const { cards } = await this.helperRequest<{ cards: RawVintedCard[] }>("collect", {
      url: this.searchUrl(search),
      navigationTimeoutMs: this.navigationTimeoutMs,
      maxItems: this.maxItems
    }, this.navigationTimeoutMs + 20_000);
    const fetchedAt = this.now().toISOString();
    const items = cards.flatMap((card): CatalogItem[] => {
      const externalId = itemIdFromHref(card.href);
      const price = parsePrice(card.priceText);
      if (!externalId || price === null) return [];
      const href = new URL(card.href, VINTED_ORIGIN).toString();
      const title = titleFromCard(card, href);
      const size = optionalText(card.size) ?? card.text.match(/taille\s*:?\s*([^\n·|]+)/i)?.[1]?.trim();
      const imageUrl = httpUrl(card.imageUrl);
      return [{
        provider: this.name,
        externalId,
        market: search.market,
        title,
        description: [title, card.brand, size].filter(Boolean).join(" · "),
        price,
        currency: search.filters.currency || "EUR",
        url: href,
        images: imageUrl ? [{ url: imageUrl, alt: card.imageAlt || title }] : [],
        brand: optionalText(card.brand),
        size: optionalText(size),
        condition: normalizeCondition(card.condition),
        publishedAt: fetchedAt,
        mediaCacheAllowed: false,
        metadata: { publishedAtSource: "first-seen", collection: "playwright-stealth" }
      }];
    }).filter((item) => itemMatchesSearch(item, search));

    if (cards.length > 0 && items.length === 0) {
      throw new Error("Les cartes Vinted ont été trouvées, mais leur format n’a pas pu être interprété");
    }
    return { items, fetchedAt };
  }

  private async helper(): Promise<ChildProcessWithoutNullStreams> {
    if (this.closing) throw new Error("Le provider Vinted est en cours d’arrêt");
    if (!this.helperPromise) {
      const helperPath = fileURLToPath(new URL("./vinted-browser.mjs", import.meta.url));
      this.helperPromise = new Promise((resolve, reject) => {
        const child = spawn(this.nodeExecutable, [helperPath], {
          stdio: ["pipe", "pipe", "pipe"],
          env: { ...process.env, VINTED_HELPER_HEADLESS: String(this.headless) },
          windowsHide: true
        });
        let started = false;
        child.once("error", (error) => {
          if (!started) {
            this.helperPromise = null;
            reject(new Error(`Impossible de démarrer Node.js (${this.nodeExecutable}) : ${error.message}`));
          }
        });
        child.once("spawn", () => {
          started = true;
          this.helperProcess = child;
          this.attachHelper(child);
          resolve(child);
        });
      });
    }
    return this.helperPromise;
  }

  private attachHelper(child: ChildProcessWithoutNullStreams): void {
    createInterface({ input: child.stdout }).on("line", (line) => {
      let response: HelperResponse;
      try {
        response = JSON.parse(line) as HelperResponse;
      } catch {
        return;
      }
      const pending = this.pendingRequests.get(response.id);
      if (!pending) return;
      clearTimeout(pending.timer);
      this.pendingRequests.delete(response.id);
      if (response.ok) pending.resolve(response.result);
      else pending.reject(new Error(response.error || "Erreur du navigateur Vinted"));
    });
    createInterface({ input: child.stderr }).on("line", (line) => {
      if (!line.trim()) return;
      this.helperErrors.push(line.trim());
      if (this.helperErrors.length > 5) this.helperErrors.shift();
    });
    child.once("exit", (code, signal) => {
      const details = this.helperErrors.length ? ` — ${this.helperErrors.join(" | ")}` : "";
      const error = new Error(`Le processus navigateur Vinted s’est arrêté (${signal ?? code ?? "inconnu"})${details}`);
      for (const pending of this.pendingRequests.values()) {
        clearTimeout(pending.timer);
        pending.reject(error);
      }
      this.pendingRequests.clear();
      if (this.helperProcess === child) this.helperProcess = null;
      this.helperPromise = null;
    });
  }

  private async helperRequest<T>(type: "health" | "collect" | "close", payload: object, timeoutMs: number): Promise<T> {
    const child = await this.helper();
    const id = ++this.helperRequestId;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingRequests.delete(id);
        reject(new Error(`Délai dépassé pour la commande navigateur « ${type} »`));
      }, timeoutMs);
      this.pendingRequests.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
        timer
      });
      child.stdin.write(`${JSON.stringify({ id, type, payload })}\n`, (error) => {
        if (!error) return;
        clearTimeout(timer);
        this.pendingRequests.delete(id);
        reject(error);
      });
    });
  }
}

export function createCatalogProvider(): CatalogProvider {
  const provider = (process.env.CATALOG_PROVIDER ?? "mock").trim().toLocaleLowerCase();
  if (provider === "mock") return new MockCatalogProvider({ failSometimes: process.env.MOCK_FAILURES === "true" });
  if (provider === "vinted" || provider === "vinted-playwright") {
    if (process.env.VINTED_AUTHORIZATION_CONFIRMED !== "true") {
      throw new Error("VINTED_AUTHORIZATION_CONFIRMED=true est requis pour activer le provider Vinted");
    }
    return new VintedPlaywrightProvider({
      headless: process.env.VINTED_HEADLESS !== "false",
      minIntervalMs: positiveInteger(process.env.VINTED_MIN_INTERVAL_SECONDS, 20) * 1_000,
      navigationTimeoutMs: positiveInteger(process.env.VINTED_NAVIGATION_TIMEOUT_SECONDS, 25) * 1_000,
      maxItems: positiveInteger(process.env.VINTED_MAX_ITEMS, 40)
    });
  }
  throw new Error(`CATALOG_PROVIDER inconnu : ${provider}`);
}
