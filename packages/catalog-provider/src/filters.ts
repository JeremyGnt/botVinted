import type { VintedCategoryOption, VintedFilterCatalog, VintedSizeGroup } from "@pga/contracts";

const VINTED_CONDITIONS = [
  { value: "new", label: "Neuf avec étiquette" },
  { value: "new_without_tags", label: "Neuf sans étiquette" },
  { value: "very_good", label: "Très bon état" },
  { value: "good", label: "Bon état" },
  { value: "satisfactory", label: "Satisfaisant" }
];

export interface RawVintedCatalog {
  id: number;
  title: string;
  catalogs?: RawVintedCatalog[];
}

export interface RawVintedSizeGroup {
  id: number;
  caption: string;
  description?: string;
  sizes?: Array<{ id: number; title: string }>;
}

export interface RawVintedColor {
  id: number;
  title: string;
  hex?: string;
}

export interface RawVintedFilters {
  catalogs?: RawVintedCatalog[];
  sizeGroups?: { size_groups?: RawVintedSizeGroup[] };
  colors?: { colors?: RawVintedColor[] };
}

export interface RawVintedBrand {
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
