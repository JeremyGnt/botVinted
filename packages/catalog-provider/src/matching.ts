import type { CatalogItem, SavedSearch } from "@pga/contracts";
import { normalizeCondition, normalizeSearchText } from "./normalization";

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
