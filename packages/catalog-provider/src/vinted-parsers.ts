import type { ItemImage } from "@pga/contracts";
import { normalizeCondition } from "./normalization";

const VINTED_ORIGIN = "https://www.vinted.fr";

export interface RawVintedCard {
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

export function parsePrice(value: string): number | null {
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

export function itemIdFromHref(href: string): string | null {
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

export function titleFromCard(card: RawVintedCard, href: string): string {
  const imageTitle = card.imageAlt?.split("|")[0]?.split(/,\s*marque\s*:/i)[0]?.trim();
  if (imageTitle && imageTitle.toLocaleLowerCase("fr-FR") !== card.brand?.toLocaleLowerCase("fr-FR")) return imageTitle;
  const slug = new URL(href).pathname.replace(/^\/items\/\d+-?/, "").replace(/-/g, " ").trim();
  if (slug && slug.toLocaleLowerCase("fr-FR") !== card.brand?.toLocaleLowerCase("fr-FR")) return slug;
  const explicit = card.title.trim();
  return explicit || slug || `Annonce Vinted ${itemIdFromHref(href) ?? ""}`.trim();
}

export function optionalText(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed || undefined;
}

export function httpUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value, VINTED_ORIGIN);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}



export function conditionFromCard(card: RawVintedCard): string | undefined {
  const imageCondition = card.imageAlt?.match(/(?:état|condition)\s*:\s*([^,|]+)/i)?.[1];
  const textCondition = card.text.match(/(neuf avec étiquette|neuf sans étiquette|très bon état|bon état|satisfaisant)/i)?.[1];
  return normalizeCondition(card.condition) ?? normalizeCondition(imageCondition) ?? normalizeCondition(textCondition);
}
