import type {
  CatalogItem,
  ItemImage,
  ProviderHealth,
  ProviderSearchResult,
  SavedSearch,
  VintedBrandOption,
  VintedFilterCatalog
} from "@pga/contracts";
import { buildVintedSearchUrl } from "@pga/contracts";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";
import { buildVintedFilterCatalog, type RawVintedBrand, type RawVintedFilters } from "./filters";
import { itemMatchesSearch } from "./matching";
import { normalizeCondition } from "./normalization";
import {
  conditionFromCard,
  extractVintedGalleryImages,
  httpUrl,
  itemIdFromHref,
  optionalText,
  parsePrice,
  titleFromCard,
  type RawVintedCard
} from "./vinted-parsers";
import type { CatalogProvider, VintedPlaywrightProviderOptions } from "./types";

const VINTED_ORIGIN = "https://www.vinted.fr";
const MIN_VINTED_INTERVAL_MS = 20_000;
const LEGACY_VINTED_CATEGORIES = new Set(["women", "men", "kids", "home"]);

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
  private readonly brandSearches = new Map<string, Promise<VintedBrandOption[]>>();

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
    if (!keyword) return [];
    const cacheKey = keyword.toLocaleLowerCase("fr-FR");
    const pending = this.brandSearches.get(cacheKey);
    if (pending) return pending;

    // Brand suggestions are an interactive API lookup on a dedicated Chromium
    // page. They must not wait behind the serialized, rate-limited catalog polls.
    const request = this.helperRequest<{ brands?: RawVintedBrand[] }>(
      "brands",
      { keyword, navigationTimeoutMs: this.navigationTimeoutMs },
      this.navigationTimeoutMs + 10_000
    ).then((raw) => {
      return (raw.brands ?? []).slice(0, 40).map((brand) => ({
        value: String(brand.id),
        label: brand.title,
        slug: brand.slug,
        itemCount: brand.item_count
      }));
    });
    this.brandSearches.set(cacheKey, request);
    void request.finally(() => {
      if (this.brandSearches.get(cacheKey) === request) this.brandSearches.delete(cacheKey);
    }).catch(() => undefined);
    return request;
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
