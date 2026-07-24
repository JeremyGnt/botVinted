import { VintedPlaywrightProvider } from "./VintedPlaywrightProvider";
import type { CatalogProvider } from "./types";

export { buildVintedSearchUrl } from "@pga/contracts";
export { buildVintedFilterCatalog, flattenVintedCategories } from "./filters";
export { itemMatchesSearch } from "./matching";
export { normalizeSearchText } from "./normalization";
export { extractVintedGalleryImages } from "./vinted-parsers";
export { VintedPlaywrightProvider } from "./VintedPlaywrightProvider";
export type { CatalogProvider, VintedPlaywrightProviderOptions } from "./types";

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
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
