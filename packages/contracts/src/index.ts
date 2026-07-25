import { z } from "zod";

export type { Database } from "./database.types";

export const searchFiltersSchema = z.object({
  category: z.string().optional(),
  brands: z.array(z.string()).default([]),
  sizes: z.array(z.string()).default([]),
  conditions: z.array(z.string()).default([]),
  colors: z.array(z.string()).default([]),
  materials: z.array(z.string()).default([]),
  pattern: z.string().optional(),
  minPrice: z.number().min(0).optional(),
  maxPrice: z.number().min(0).optional(),
  currency: z.string().length(3).default("EUR"),
  sellerCountry: z.string().length(2).optional(),
  providerSpecific: z.record(z.string(), z.unknown()).default({})
}).refine(
  ({ minPrice, maxPrice }) => minPrice === undefined || maxPrice === undefined || minPrice <= maxPrice,
  { message: "Le prix minimum doit être inférieur au prix maximum", path: ["minPrice"] }
);

const searchQuerySchema = z.string().trim().max(80).refine(
  (value) => value === "" || /^\S+(?: \S+)?$/.test(value),
  "Utilisez au maximum 2 mots-clés séparés par un espace"
);

const searchNameSchema = z.string().trim().min(2).max(80);
const includeTermsSchema = z.array(z.string().trim().min(1).max(80)).max(20);
const includeModeSchema = z.enum(["all", "any"]);
const excludeTermsSchema = z.array(z.string().trim().min(1).max(80)).max(30);
const marketSchema = z.string().length(2);
const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/);

const createSearchBaseSchema = z.object({
  name: searchNameSchema,
  query: searchQuerySchema.default(""),
  includeTerms: includeTermsSchema.default([]),
  includeMode: includeModeSchema.default("all"),
  excludeTerms: excludeTermsSchema.default([]),
  market: marketSchema.default("FR"),
  enabled: z.boolean().default(true),
  color: colorSchema.default("#54D6B7"),
  filters: searchFiltersSchema.default({
    brands: [], sizes: [], conditions: [], colors: [], materials: [], currency: "EUR", providerSpecific: {}
  })
});

export const createSearchSchema = createSearchBaseSchema.refine(
  ({ filters }) => Boolean(filters.category?.trim()),
  { message: "Le type de produit est obligatoire", path: ["filters", "category"] }
);

// Keep PATCH fields genuinely optional. Calling partial() on the creation
// schema would retain its defaults and turn { enabled } into a full payload,
// overwriting the saved filters with empty values.
export const updateSearchSchema = z.object({
  name: searchNameSchema.optional(),
  query: searchQuerySchema.optional(),
  includeTerms: includeTermsSchema.optional(),
  includeMode: includeModeSchema.optional(),
  excludeTerms: excludeTermsSchema.optional(),
  market: marketSchema.optional(),
  enabled: z.boolean().optional(),
  color: colorSchema.optional(),
  filters: searchFiltersSchema.optional(),
  archived: z.boolean().optional()
});

export type SearchFilters = z.infer<typeof searchFiltersSchema>;
export type CreateSearchInput = z.infer<typeof createSearchSchema>;
export type UpdateSearchInput = z.infer<typeof updateSearchSchema>;

export type IncludeMode = "all" | "any";
export type FeedRange = "today" | "week" | "all";
export type PushDestination = "guardian" | "vinted";

export interface SavedSearch extends CreateSearchInput {
  id: string;
  ownerId: string;
  provider: string;
  archived: boolean;
  baselineAt: string | null;
  lastPolledAt: string | null;
  nextPollAt: string;
  lastError: string | null;
  failureCount: number;
  createdAt: string;
  updatedAt: string;
}

const VINTED_ORIGIN = "https://www.vinted.fr";
const VINTED_CATEGORY_PATHS: Record<string, string> = {
  women: "/catalog/1904-women",
  men: "/catalog/5-men",
  kids: "/catalog/1193-kids",
  home: "/catalog/1918-home"
};
const VINTED_STATUS_IDS: Record<string, string> = {
  new: "6",
  new_without_tags: "1",
  very_good: "2",
  good: "3",
  satisfactory: "4"
};

/**
 * Builds the exact catalog URL opened by the Playwright provider.
 * Keeping this in the shared contract makes the copied UI link and the bot
 * navigation impossible to drift apart.
 */
export function buildVintedSearchUrl(search: SavedSearch): string {
  const category = search.filters.category;
  const categoryPath = category && !/^\d+$/.test(category) ? VINTED_CATEGORY_PATHS[category] : undefined;
  const url = new URL(categoryPath ?? "/catalog", VINTED_ORIGIN);
  if (category && /^\d+$/.test(category)) url.searchParams.append("catalog[]", category);
  if (search.query.trim()) url.searchParams.set("search_text", search.query.trim());
  url.searchParams.set("order", "newest_first");
  if (search.filters.minPrice !== undefined) url.searchParams.set("price_from", String(search.filters.minPrice));
  if (search.filters.maxPrice !== undefined) url.searchParams.set("price_to", String(search.filters.maxPrice));
  url.searchParams.set("currency", search.filters.currency || "EUR");
  for (const condition of search.filters.conditions) {
    const statusId = VINTED_STATUS_IDS[condition];
    if (statusId) url.searchParams.append("status_ids[]", statusId);
  }
  for (const brand of search.filters.brands) if (/^\d+$/.test(brand)) url.searchParams.append("brand_ids[]", brand);
  for (const size of search.filters.sizes) if (/^\d+$/.test(size)) url.searchParams.append("size_ids[]", size);
  for (const color of search.filters.colors) if (/^\d+$/.test(color)) url.searchParams.append("color_ids[]", color);
  return url.toString();
}

export interface ItemImage {
  url: string;
  width?: number;
  height?: number;
  alt?: string;
}

export interface CatalogItem {
  id?: string;
  provider: string;
  externalId: string;
  market: string;
  title: string;
  description: string;
  price: number;
  currency: string;
  url: string;
  images: ItemImage[];
  brand?: string;
  size?: string;
  condition?: string;
  color?: string;
  sellerName?: string;
  sellerCountry?: string;
  sellerRating?: number;
  sellerReviewCount?: number;
  publishedAt: string;
  firstSeenAt?: string;
  mediaCacheAllowed: boolean;
  metadata?: Record<string, unknown>;
}

export interface FeedItem extends CatalogItem {
  id: string;
  firstSeenAt: string;
  isRead: boolean;
  isNew: boolean;
  searches: Array<{ id: string; name: string; color: string }>;
}

export interface FeedPage {
  items: FeedItem[];
  nextCursor: string | null;
}

export interface FilterOption {
  value: string;
  label: string;
  parent?: string;
}

export interface FilterDefinition {
  key: keyof SearchFilters | string;
  label: string;
  type: "single" | "multi" | "number" | "text";
  options?: FilterOption[];
  unit?: string;
}

export interface VintedCategoryOption extends FilterOption {
  path: string[];
  depth: number;
  hasChildren: boolean;
}

export interface VintedSizeGroup {
  value: string;
  label: string;
  description?: string;
  options: FilterOption[];
}

export interface VintedColorOption extends FilterOption {
  hex?: string;
}

export interface VintedBrandOption extends FilterOption {
  slug?: string;
  itemCount?: number;
}

export interface VintedFilterCatalog {
  categories: VintedCategoryOption[];
  sizeGroups: VintedSizeGroup[];
  conditions: FilterOption[];
  colors: VintedColorOption[];
  fetchedAt: string;
}

export interface ProviderSearchResult {
  items: CatalogItem[];
  cursor?: string;
  fetchedAt: string;
}

export interface ProviderHealth {
  ok: boolean;
  name: string;
  latencyMs: number;
  message?: string;
}

export interface UserSettings {
  ownerId: string;
  pushDestination: PushDestination;
  burstDetailLimit: number;
  feedRetentionDays: number;
  offlineItemLimit: number;
  locale: string;
  timezone: string;
}

export interface PushSubscriptionInput {
  endpoint: string;
  expirationTime: number | null;
  keys: { p256dh: string; auth: string };
  userAgent?: string;
}

export interface PublicConfig {
  appUrl: string;
  vapidPublicKey: string | null;
  pollIntervalSeconds: number;
}

export interface AccountSummary {
  id: string;
  email: string;
  isAdmin: boolean;
}

export interface AccountSessionStatus {
  authenticated: boolean;
  account: AccountSummary | null;
}

/** @deprecated Use AccountSessionStatus. */
export type OwnerSessionStatus = AccountSessionStatus;

export interface WorkerStatus {
  running: boolean;
  provider: ProviderHealth;
  lastTickAt: string | null;
  activeSearches: number;
  outboxPending: number;
  latencyP50Ms: number | null;
  latencyP95Ms: number | null;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}
