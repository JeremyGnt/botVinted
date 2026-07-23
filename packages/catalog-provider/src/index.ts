import type {
  CatalogItem,
  ItemImage,
  ProviderHealth,
  ProviderSearchResult,
  SavedSearch,
  VintedBrandOption,
  VintedCategoryOption,
  VintedFilterCatalog,
  VintedSizeGroup
} from "@pga/contracts";
import { buildVintedSearchUrl } from "@pga/contracts";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";

export { buildVintedSearchUrl } from "@pga/contracts";

export interface CatalogProvider {
  readonly name: string;
  healthCheck(): Promise<ProviderHealth>;
  getFilterDefinitions(market: string): Promise<VintedFilterCatalog>;
  searchBrands(market: string, query: string): Promise<VintedBrandOption[]>;
  baseline(search: SavedSearch): Promise<ProviderSearchResult>;
  search(search: SavedSearch, cursor?: string): Promise<ProviderSearchResult>;
  getItemSellerDetails?(url: string): Promise<{
    sellerName?: string;
    sellerRating?: number;
    sellerReviewCount?: number;
  }>;
  getItemImages?(url: string, alt?: string): Promise<ItemImage[]>;
  close?(): Promise<void>;
}

const VINTED_CONDITIONS = [
  { value: "new", label: "Neuf avec étiquette" },
  { value: "new_without_tags", label: "Neuf sans étiquette" },
  { value: "very_good", label: "Très bon état" },
  { value: "good", label: "Bon état" },
  { value: "satisfactory", label: "Satisfaisant" }
];

interface RawVintedCatalog {
  id: number;
  title: string;
  catalogs?: RawVintedCatalog[];
}

interface RawVintedSizeGroup {
  id: number;
  caption: string;
  description?: string;
  sizes?: Array<{ id: number; title: string }>;
}

interface RawVintedColor {
  id: number;
  title: string;
  hex?: string;
}

interface RawVintedFilters {
  catalogs?: RawVintedCatalog[];
  sizeGroups?: { size_groups?: RawVintedSizeGroup[] };
  colors?: { colors?: RawVintedColor[] };
}

interface RawVintedBrand {
  id: number;
  title: string;
  slug?: string;
  item_count?: number;
}

export function flattenVintedCategories(catalogs: RawVintedCatalog[]): VintedCategoryOption[] {
  const options: VintedCategoryOption[] = [];
  const visit = (nodes: RawVintedCatalog[], parent: string | undefined, path: string[]) => {
    for (const node of nodes) {
      const value = String(node.id);
      const nextPath = [...path, node.title];
      const children = node.catalogs ?? [];
      options.push({ value, label: node.title, parent, path: nextPath, depth: path.length, hasChildren: children.length > 0 });
      visit(children, value, nextPath);
    }
  };
  visit(catalogs, undefined, []);
  return options;
}

export function buildVintedFilterCatalog(raw: RawVintedFilters, fetchedAt = new Date().toISOString()): VintedFilterCatalog {
  return {
    categories: flattenVintedCategories(raw.catalogs ?? []),
    sizeGroups: (raw.sizeGroups?.size_groups ?? []).map((group): VintedSizeGroup => ({
      value: String(group.id),
      label: group.caption,
      description: group.description,
      options: (group.sizes ?? []).map((size) => ({ value: String(size.id), label: size.title }))
    })),
    conditions: VINTED_CONDITIONS,
    colors: (raw.colors?.colors ?? []).map((color) => ({
      value: String(color.id),
      label: color.title,
      hex: color.hex ? `#${color.hex}` : undefined
    })),
    fetchedAt
  };
}

export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr-FR")
    .replace(/['’\-]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function selectedFilterLabels(search: SavedSearch, key: "brandLabels" | "sizeLabels" | "colorLabels", values: string[]): string[] {
  const labels = search.filters.providerSpecific[key];
  const labelMap = labels && typeof labels === "object" && !Array.isArray(labels)
    ? labels as Record<string, unknown>
    : {};
  return values.flatMap((value) => {
    if (!/^\d+$/.test(value)) return [value];
    const label = labelMap[value];
    return typeof label === "string" && label.trim() ? [label] : [];
  });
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
  const selectedBrands = selectedFilterLabels(search, "brandLabels", brands).map(normalizeSearchText);
  const selectedSizes = selectedFilterLabels(search, "sizeLabels", sizes);
  const selectedColors = selectedFilterLabels(search, "colorLabels", colors).map(normalizeSearchText);
  // Vinted already applies these filters in the native catalog URL. Catalog
  // cards do not expose every field for every category, so only reject a card
  // when the corresponding value is actually present and contradicts it.
  if (selectedBrands.length && item.brand && !selectedBrands.includes(normalizeSearchText(item.brand))) return false;
  if (selectedSizes.length && item.size && !normalizeCondition(item.size)) {
    const itemSizes = (item.size ?? "").split(/\s*\/\s*|\s*,\s*/).map(normalizeSearchText).filter(Boolean);
    const acceptedSizes = selectedSizes.flatMap((size) => size.split(/\s*\/\s*|\s*,\s*/)).map(normalizeSearchText).filter(Boolean);
    if (!acceptedSizes.some((size) => itemSizes.includes(size))) return false;
  }
  // Catalog cards do not always expose their color. Validate it when present;
  // otherwise the native Vinted URL remains the source of truth for this filter.
  if (selectedColors.length && item.color && !selectedColors.includes(normalizeSearchText(item.color))) return false;
  if (conditions.length && item.condition && !conditions.includes(item.condition)) return false;
  if (sellerCountry && item.sellerCountry !== sellerCountry) return false;
  if (minPrice !== undefined && item.price < minPrice) return false;
  if (maxPrice !== undefined && item.price > maxPrice) return false;
  return true;
}

const VINTED_ORIGIN = "https://www.vinted.fr";
const MIN_VINTED_INTERVAL_MS = 20_000;
const LEGACY_VINTED_CATEGORIES = new Set(["women", "men", "kids", "home"]);

interface RawVintedCard {
  href: string;
  text: string;
  title: string;
  brand?: string;
  size?: string;
  condition?: string;
  imageUrl?: string;
  imageAlt?: string;
  images?: Array<{ url: string; alt?: string }>;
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
  child: ChildProcessWithoutNullStreams;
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

interface RawVintedGalleryPhoto {
  image_no?: number;
  width?: number;
  height?: number;
  url?: string;
}

function matchingBracketEnd(value: string, start: number): number {
  let depth = 0;
  for (let index = start; index < value.length; index += 1) {
    if (value[index] === "[") depth += 1;
    if (value[index] !== "]") continue;
    depth -= 1;
    if (depth === 0) return index;
  }
  return -1;
}

export function extractVintedGalleryImages(html: string, itemId: string, alt?: string): ItemImage[] {
  const formats = [
    {
      gallery: '\\"name\\":\\"gallery\\"',
      item: `\\"item_id\\":${itemId}`,
      photos: '\\"photos\\":',
      escaped: true
    },
    {
      gallery: '"name":"gallery"',
      item: `"item_id":${itemId}`,
      photos: '"photos":',
      escaped: false
    }
  ];

  for (const format of formats) {
    let searchFrom = 0;
    while (searchFrom < html.length) {
      const galleryStart = html.indexOf(format.gallery, searchFrom);
      if (galleryStart < 0) break;
      searchFrom = galleryStart + format.gallery.length;
      const galleryPrefix = html.slice(galleryStart, galleryStart + 1_000);
      if (!galleryPrefix.includes(format.item)) continue;
      const photosMarker = html.indexOf(format.photos, galleryStart);
      if (photosMarker < 0 || photosMarker > galleryStart + 1_000) continue;
      const arrayStart = html.indexOf("[", photosMarker + format.photos.length);
      if (arrayStart < 0) continue;
      const arrayEnd = matchingBracketEnd(html, arrayStart);
      if (arrayEnd < 0) continue;
      const raw = html.slice(arrayStart, arrayEnd + 1);
      try {
        const photos = JSON.parse(format.escaped ? raw.replace(/\\"/g, '"') : raw) as RawVintedGalleryPhoto[];
        return photos
          .sort((left, right) => (left.image_no ?? 0) - (right.image_no ?? 0))
          .flatMap((photo): ItemImage[] => {
            const url = httpUrl(photo.url);
            if (!url || !/(?:^|\.)vinted\.net$/i.test(new URL(url).hostname)) return [];
            return [{
              url,
              ...(photo.width ? { width: photo.width } : {}),
              ...(photo.height ? { height: photo.height } : {}),
              ...(alt ? { alt } : {})
            }];
          });
      } catch {
        // Vinted can ship more than one serialized page payload. Keep looking
        // if one of them is incomplete rather than discarding the gallery.
      }
    }
  }
  return [];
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
  if (condition.includes("neuf sans etiquette")) return "new_without_tags";
  if (condition.includes("tres bon etat")) return "very_good";
  if (condition.includes("bon etat")) return "good";
  if (condition.includes("satisfaisant")) return "satisfactory";
  return undefined;
}

function conditionFromCard(card: RawVintedCard): string | undefined {
  const imageCondition = card.imageAlt?.match(/(?:état|condition)\s*:\s*([^,|]+)/i)?.[1];
  const textCondition = card.text.match(/(neuf avec étiquette|neuf sans étiquette|très bon état|bon état|satisfaisant)/i)?.[1];
  return normalizeCondition(card.condition) ?? normalizeCondition(imageCondition) ?? normalizeCondition(textCondition);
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
  private filterCatalogCache: { expiresAt: number; value: VintedFilterCatalog } | null = null;

  constructor(options: VintedPlaywrightProviderOptions = {}) {
    this.headless = options.headless ?? true;
    this.minIntervalMs = Math.max(MIN_VINTED_INTERVAL_MS, options.minIntervalMs ?? MIN_VINTED_INTERVAL_MS);
    this.navigationTimeoutMs = Math.max(5_000, options.navigationTimeoutMs ?? 25_000);
    this.maxItems = Math.min(100, Math.max(1, options.maxItems ?? 100));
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

  async getFilterDefinitions(market: string): Promise<VintedFilterCatalog> {
    if (market !== "FR") throw new Error(`Marché Vinted non pris en charge : ${market}`);
    if (this.filterCatalogCache && this.filterCatalogCache.expiresAt > Date.now()) return this.filterCatalogCache.value;
    return this.enqueue(async () => {
      if (this.filterCatalogCache && this.filterCatalogCache.expiresAt > Date.now()) return this.filterCatalogCache.value;
      const raw = await this.helperRequest<RawVintedFilters>("filters", {}, this.navigationTimeoutMs + 20_000);
      const value = buildVintedFilterCatalog(raw, this.now().toISOString());
      if (!value.categories.length || !value.sizeGroups.length || !value.colors.length) {
        throw new Error("Vinted n’a pas renvoyé le catalogue complet de ses filtres");
      }
      this.lastNavigationAt = Date.now();
      this.filterCatalogCache = { expiresAt: Date.now() + 60 * 60 * 1_000, value };
      return value;
    });
  }

  async searchBrands(market: string, query: string): Promise<VintedBrandOption[]> {
    if (market !== "FR") throw new Error(`Marché Vinted non pris en charge : ${market}`);
    const keyword = query.trim();
    return this.enqueue(async () => {
      const raw = await this.helperRequest<{ brands?: RawVintedBrand[] }>("brands", { keyword }, 15_000);
      return (raw.brands ?? []).slice(0, 40).map((brand) => ({
        value: String(brand.id),
        label: brand.title,
        slug: brand.slug,
        itemCount: brand.item_count
      }));
    });
  }

  async baseline(search: SavedSearch): Promise<ProviderSearchResult> {
    return this.collect(search);
  }

  async search(search: SavedSearch): Promise<ProviderSearchResult> {
    return this.collect(search);
  }

  async getItemSellerDetails(url: string): Promise<{ sellerName?: string; sellerRating?: number; sellerReviewCount?: number }> {
    return this.enqueue(async () => {
      const waitMs = this.lastNavigationAt + this.minIntervalMs - Date.now();
      if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
      this.lastNavigationAt = Date.now();
      return this.helperRequest("item-seller", {
        url,
        navigationTimeoutMs: this.navigationTimeoutMs
      }, this.navigationTimeoutMs + 20_000);
    });
  }

  async getItemImages(url: string, alt?: string): Promise<ItemImage[]> {
    const itemId = itemIdFromHref(url);
    if (!itemId) throw new Error("Navigation refusée hors d’une annonce Vinted autorisée");
    const response = await fetch(url, {
      headers: {
        accept: "text/html,application/xhtml+xml",
        "accept-language": "fr-FR,fr;q=0.9,en;q=0.7",
        "user-agent": "Mozilla/5.0 (compatible; VintBot/1.0)"
      },
      redirect: "follow",
      signal: AbortSignal.timeout(this.navigationTimeoutMs)
    });
    if (!response.ok || itemIdFromHref(response.url) !== itemId) {
      throw new Error(`Vinted a répondu avec le statut HTTP ${response.status}`);
    }
    const html = await response.text();
    const images = extractVintedGalleryImages(html, itemId, alt);
    if (!images.length) {
      if (/<title>[^<]*(?:captcha|access denied)|vérifions que vous êtes humain|verify you are human/i.test(html)) {
        throw new Error("Vinted demande une vérification humaine ; aucun contournement CAPTCHA n’est exécuté");
      }
      throw new Error("La galerie de l’annonce Vinted est introuvable");
    }
    return images;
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
    const unsupported = [
      search.filters.category && !/^\d+$/.test(search.filters.category) && !LEGACY_VINTED_CATEGORIES.has(search.filters.category) ? "catégorie" : "",
      search.filters.materials.length ? "matières" : "",
      search.filters.pattern ? "motif" : "",
      search.filters.sellerCountry ? "pays vendeur" : ""
    ].filter(Boolean);
    if (unsupported.length) {
      throw new Error(`Filtres non disponibles avec les cartes catalogue Vinted : ${unsupported.join(", ")}`);
    }
    return this.enqueue(async () => {
      const waitMs = this.lastNavigationAt + this.minIntervalMs - Date.now();
      if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
      this.lastNavigationAt = Date.now();
      return this.navigateAndExtract(search);
    });
  }

  private searchUrl(search: SavedSearch): string {
    return buildVintedSearchUrl(search);
  }

  private async navigateAndExtract(search: SavedSearch): Promise<ProviderSearchResult> {
    const { cards } = await this.helperRequest<{ cards: RawVintedCard[] }>("collect", {
      url: this.searchUrl(search),
      navigationTimeoutMs: this.navigationTimeoutMs,
      maxItems: this.maxItems
    }, this.navigationTimeoutMs + 20_000);
    const fetchedAt = this.now().toISOString();
    const parsedItems = cards.flatMap((card): CatalogItem[] => {
      const externalId = itemIdFromHref(card.href);
      const price = parsePrice(card.priceText);
      if (!externalId || price === null) return [];
      const href = new URL(card.href, VINTED_ORIGIN).toString();
      const title = titleFromCard(card, href);
      const rawSize = optionalText(card.size) ?? card.text.match(/taille\s*:?\s*([^\n·|]+)/i)?.[1]?.trim();
      const size = rawSize && !normalizeCondition(rawSize) ? rawSize : undefined;
      const condition = conditionFromCard(card);
      const images: Array<{ url: string; alt?: string }> = (card.images ?? []).flatMap((image) => {
        const url = httpUrl(image.url);
        const alt = optionalText(image.alt);
        return url ? [{ url, ...(alt ? { alt } : {}) }] : [];
      });
      const imageUrl = httpUrl(card.imageUrl);
      if (imageUrl && !images.some((image) => image.url === imageUrl)) images.unshift({ url: imageUrl, alt: card.imageAlt || title });
      return [{
        provider: this.name,
        externalId,
        market: search.market,
        title,
        description: [title, card.brand, size].filter(Boolean).join(" · "),
        price,
        currency: search.filters.currency || "EUR",
        url: href,
        images: images.map((image) => ({ url: image.url, alt: image.alt || card.imageAlt || title })),
        brand: optionalText(card.brand),
        size: optionalText(size),
        condition,
        publishedAt: fetchedAt,
        mediaCacheAllowed: false,
        metadata: { publishedAtSource: "first-seen", collection: "playwright-stealth" }
      }];
    });

    if (cards.length > 0 && parsedItems.length === 0) {
      throw new Error("Les cartes Vinted ont été trouvées, mais leur format n’a pas pu être interprété");
    }
    const items = parsedItems.filter((item) => itemMatchesSearch(item, search));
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
      if (!pending || pending.child !== child) return;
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
      for (const [id, pending] of this.pendingRequests) {
        if (pending.child !== child) continue;
        clearTimeout(pending.timer);
        pending.reject(error);
        this.pendingRequests.delete(id);
      }
      if (this.helperProcess === child) {
        this.helperProcess = null;
        this.helperPromise = null;
      }
    });
  }

  private invalidateHelper(child: ChildProcessWithoutNullStreams, error: Error): void {
    for (const [id, pending] of this.pendingRequests) {
      if (pending.child !== child) continue;
      clearTimeout(pending.timer);
      pending.reject(error);
      this.pendingRequests.delete(id);
    }
    if (this.helperProcess === child) {
      this.helperProcess = null;
      this.helperPromise = null;
    }
    if (child.exitCode === null) child.kill("SIGKILL");
  }

  private async helperRequest<T>(type: "health" | "collect" | "item-seller" | "filters" | "brands" | "close", payload: object, timeoutMs: number): Promise<T> {
    const child = await this.helper();
    const id = ++this.helperRequestId;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.invalidateHelper(child, new Error(`Délai dépassé pour la commande navigateur « ${type} » ; session Chromium redémarrée`));
      }, timeoutMs);
      this.pendingRequests.set(id, {
        child,
        resolve: (value) => resolve(value as T),
        reject,
        timer
      });
      child.stdin.write(`${JSON.stringify({ id, type, payload })}\n`, (error) => {
        if (!error) return;
        this.invalidateHelper(child, error);
      });
    });
  }
}

export function createCatalogProvider(): CatalogProvider {
  const provider = (process.env.CATALOG_PROVIDER ?? "vinted-playwright").trim().toLocaleLowerCase();
  if (provider !== "vinted" && provider !== "vinted-playwright") {
    throw new Error(`CATALOG_PROVIDER non pris en charge : ${provider}`);
  }
  if (process.env.VINTED_AUTHORIZATION_CONFIRMED !== "true") {
    throw new Error("VINTED_AUTHORIZATION_CONFIRMED=true est requis pour activer le provider Vinted");
  }
  return new VintedPlaywrightProvider({
    headless: process.env.VINTED_HEADLESS !== "false",
    minIntervalMs: positiveInteger(process.env.VINTED_MIN_INTERVAL_SECONDS, 20) * 1_000,
    navigationTimeoutMs: positiveInteger(process.env.VINTED_NAVIGATION_TIMEOUT_SECONDS, 25) * 1_000,
    maxItems: positiveInteger(process.env.VINTED_MAX_ITEMS, 100)
  });
}
