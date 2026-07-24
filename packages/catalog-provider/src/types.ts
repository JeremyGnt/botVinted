import type {
  ItemImage,
  ProviderHealth,
  ProviderSearchResult,
  SavedSearch,
  VintedBrandOption,
  VintedFilterCatalog
} from "@pga/contracts";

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

export interface VintedPlaywrightProviderOptions {
  headless?: boolean;
  minIntervalMs?: number;
  navigationTimeoutMs?: number;
  maxItems?: number;
  nodeExecutable?: string;
  now?: () => Date;
}
