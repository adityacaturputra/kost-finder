/**
 * Kos item model, card merging, normalization, and serialization shared by CLI and server.
 */
import { cleanName, formatAddress, placeKey, toWhatsApp } from "./extract.mjs";

export const PIPELINE_PHASE = Object.freeze({
  SEARCH: "search",
  SEARCH_DONE: "search-done",
  ENRICH: "enrich",
  DONE: "done",
});

export const ITEM_MODE = Object.freeze({
  FOUND: "found",
  UPDATED: "updated",
});

const MERGEABLE_STRING_FIELDS = ["phone", "address", "category"];
const MERGEABLE_NULLABLE_FIELDS = ["rating", "reviewCount"];

/** Build the standard kos item object used by both CLI and server. */
export function createKosItem(card, coords, distance) {
  return {
    id: placeKey(card.url),
    name: cleanName(card.name),
    url: card.url,
    lat: coords.lat,
    lng: coords.lng,
    distance,
    category: card.category ?? null,
    phone: card.phone ?? null,
    whatsapp: null,
    website: null,
    address: card.address ?? null,
    rating: card.rating ?? null,
    reviewCount: card.reviewCount ?? null,
    priceRange: null,
    plusCode: null,
    hours: null,
    photoCount: null,
    reviews: null,
    enriched: false,
    waChecked: false,
  };
}

/** Merge newly discovered feed card fields into an existing item; returns true if mutated. */
export function mergeCardIntoItem(existing, card) {
  let changed = false;
  for (const field of MERGEABLE_STRING_FIELDS) {
    if (!existing[field] && card[field]) {
      existing[field] = card[field];
      changed = true;
    }
  }
  for (const field of MERGEABLE_NULLABLE_FIELDS) {
    if (existing[field] == null && card[field] != null) {
      existing[field] = card[field];
      changed = true;
    }
  }
  return changed;
}

/** Merge fetched place details into an item without overwriting existing non-null fields. */
export function applyDetails(item, details) {
  if (!details) return item;
  item.phone = item.phone ?? details.phone ?? null;
  item.address = item.address ?? details.address ?? null;
  item.whatsapp = item.whatsapp ?? details.whatsapp ?? null;
  item.website = item.website ?? details.website ?? null;
  item.rating = item.rating ?? details.rating ?? null;
  item.reviewCount = item.reviewCount ?? details.reviewCount ?? null;
  item.category = item.category ?? details.category ?? null;
  item.priceRange = item.priceRange ?? details.priceRange ?? null;
  item.plusCode = item.plusCode ?? details.plusCode ?? null;
  item.hours = item.hours ?? details.hours ?? null;
  item.photoCount = item.photoCount ?? details.photoCount ?? null;
  item.enriched = true;
  item.waChecked = Boolean(details.waChecked);
  return item;
}

/** Effective WhatsApp link: official Google Maps link, or derived from a mobile phone number. */
export function whatsappLink(item) {
  if (item.whatsapp) return item.whatsapp;
  const num = toWhatsApp(item.phone);
  return num ? `https://wa.me/${num}` : null;
}

/** Normalize an item before sending it to clients or writing to disk. */
export function serializeItem(item) {
  return {
    ...item,
    address: formatAddress(item.address),
    whatsappLink: whatsappLink(item),
  };
}
