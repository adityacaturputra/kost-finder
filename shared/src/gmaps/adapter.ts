/**
 * Adapter Pattern: translates Google Places API (New) JSON responses into
 * internal `@kost-finder/shared` domain models (`KosItem`, `KosReview`, details, geocode).
 */
import type { KosItem, KosOrigin, KosReview } from "../types.js";
import {
  cleanName,
  formatAddress,
  haversineMeters,
  looksLikeKos,
  normalizePhone,
  normalizeWhatsAppUrl,
  placeKey,
  toWhatsApp,
} from "./normalize.js";

export interface GmapsLocalizedText {
  text?: string;
  languageCode?: string;
}

export interface GmapsLocation {
  latitude?: number;
  longitude?: number;
}

export interface GmapsReview {
  rating?: number;
  relativePublishTimeDescription?: string;
  text?: GmapsLocalizedText;
  originalText?: GmapsLocalizedText;
  authorAttribution?: {
    displayName?: string;
  };
}

export interface GmapsPlace {
  id?: string;
  displayName?: GmapsLocalizedText;
  formattedAddress?: string;
  location?: GmapsLocation;
  googleMapsUri?: string;
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  websiteUri?: string;
  rating?: number;
  userRatingCount?: number;
  primaryType?: string;
  primaryTypeDisplayName?: GmapsLocalizedText;
  types?: string[];
  priceLevel?: string;
  plusCode?: {
    compoundCode?: string;
    globalCode?: string;
  };
  regularOpeningHours?: {
    weekdayDescriptions?: string[];
  };
  currentOpeningHours?: {
    openNow?: boolean;
  };
  photos?: Array<{ name?: string }>;
  reviews?: GmapsReview[];
}

export interface GmapsSearchTextResponse {
  places?: GmapsPlace[];
  nextPageToken?: string;
}

export interface KosGeocodeResult {
  label: string;
  lat: number;
  lng: number;
  url: string;
  address: string | null;
}

export interface KosPlaceDetails {
  name: string | null;
  phone: string | null;
  address: string | null;
  website: string | null;
  whatsapp: string | null;
  rating: number | null;
  reviewCount: number | null;
  category: string | null;
  priceRange: string | null;
  plusCode: string | null;
  hours: string | null;
  photoCount: string | null;
  waChecked: boolean;
}

export interface KosReviewsPayload {
  rating: number | null;
  reviewCount: number | null;
  reviews: KosReview[];
}

const PRICE_LEVEL_LABELS: Record<string, string> = {
  PRICE_LEVEL_FREE: "Gratis",
  PRICE_LEVEL_INEXPENSIVE: "Terjangkau",
  PRICE_LEVEL_MODERATE: "Menengah",
  PRICE_LEVEL_EXPENSIVE: "Premium",
  PRICE_LEVEL_VERY_EXPENSIVE: "Sangat premium",
};

const LODGING_TYPES = new Set<string>([
  "lodging",
  "guest_house",
  "hostel",
  "bed_and_breakfast",
  "extended_stay_hotel",
  "boarding_house",
  "student_housing",
]);

function resolveMapsUrl(place: GmapsPlace, lat: number, lng: number): string {
  if (place.googleMapsUri) return place.googleMapsUri;
  if (place.id) {
    return `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(place.id)}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
}

function resolveOpeningHours(place: GmapsPlace): string | null {
  const descriptions = place.regularOpeningHours?.weekdayDescriptions;
  if (Array.isArray(descriptions) && descriptions.length > 0) {
    const first = descriptions[0] ?? "";
    if (/24\s*(jam|hours)/i.test(first)) return "Buka 24 jam";
    return place.currentOpeningHours?.openNow === true
      ? `Buka sekarang · ${first}`
      : first;
  }
  if (place.currentOpeningHours?.openNow === true) return "Buka sekarang";
  if (place.currentOpeningHours?.openNow === false) return "Sedang tutup";
  return null;
}

function resolveWhatsAppLink(whatsapp: string | null, phone: string | null): string | null {
  if (whatsapp) return whatsapp;
  const waDigits = toWhatsApp(phone);
  return waDigits ? `https://wa.me/${waDigits}` : null;
}

/** Check whether a Google Places result is likely a boarding house / lodging POI. */
export function isLikelyKosPlace(place: GmapsPlace): boolean {
  const name = place.displayName?.text ?? "";
  const category = place.primaryTypeDisplayName?.text ?? "";
  if (looksLikeKos({ name, category })) return true;
  if (/boarding|homestay|residence|indekos/i.test(`${name} ${category}`)) return true;
  if (place.primaryType && LODGING_TYPES.has(place.primaryType)) return true;
  return (place.types ?? []).some((type) => LODGING_TYPES.has(type));
}

/** Adapt a Google Places API result into a normalized geocode origin. */
export function adaptGmapsPlaceToOrigin(place: GmapsPlace): KosGeocodeResult | null {
  const lat = place.location?.latitude;
  const lng = place.location?.longitude;
  if (typeof lat !== "number" || typeof lng !== "number") return null;

  const label = cleanName(place.displayName?.text ?? place.formattedAddress ?? "");
  if (!label) return null;

  return {
    label,
    lat,
    lng,
    url: resolveMapsUrl(place, lat, lng),
    address: formatAddress(place.formattedAddress),
  };
}

/** Adapt a Google Places API place object into a `KosItem`. */
export function adaptGmapsPlaceToKosItem(
  place: GmapsPlace,
  origin: KosOrigin,
): KosItem | null {
  const lat = place.location?.latitude;
  const lng = place.location?.longitude;
  const name = cleanName(place.displayName?.text ?? "");
  if (!name || typeof lat !== "number" || typeof lng !== "number") return null;

  const url = resolveMapsUrl(place, lat, lng);
  const phone =
    normalizePhone(place.nationalPhoneNumber) ??
    normalizePhone(place.internationalPhoneNumber);
  const whatsapp = normalizeWhatsAppUrl(place.websiteUri);
  const website = whatsapp ? null : (place.websiteUri ?? null);
  const distance = Math.round(haversineMeters(origin.lat, origin.lng, lat, lng));

  return {
    id: place.id ? `gmaps:${place.id}` : placeKey(url),
    placeId: place.id ?? null,
    name,
    url,
    lat,
    lng,
    distance,
    category: place.primaryTypeDisplayName?.text ?? null,
    phone,
    whatsapp,
    whatsappLink: resolveWhatsAppLink(whatsapp, phone),
    website,
    address: formatAddress(place.formattedAddress),
    rating: typeof place.rating === "number" ? place.rating : null,
    reviewCount: typeof place.userRatingCount === "number" ? place.userRatingCount : null,
    priceRange: place.priceLevel ? (PRICE_LEVEL_LABELS[place.priceLevel] ?? null) : null,
    plusCode: place.plusCode?.compoundCode ?? place.plusCode?.globalCode ?? null,
    hours: resolveOpeningHours(place),
    photoCount: place.photos?.length ? String(place.photos.length) : null,
    reviews: place.reviews ? adaptGmapsReviews(place, 5).reviews : null,
    enriched: true,
    waChecked: Boolean(whatsapp),
  };
}

/** Adapt a Google Places API place object into `KosPlaceDetails`. */
export function adaptGmapsPlaceToDetails(place: GmapsPlace): KosPlaceDetails {
  const phone =
    normalizePhone(place.nationalPhoneNumber) ??
    normalizePhone(place.internationalPhoneNumber);
  const whatsapp = normalizeWhatsAppUrl(place.websiteUri);
  return {
    name: cleanName(place.displayName?.text ?? "") || null,
    phone,
    address: formatAddress(place.formattedAddress),
    website: whatsapp ? null : (place.websiteUri ?? null),
    whatsapp,
    rating: typeof place.rating === "number" ? place.rating : null,
    reviewCount: typeof place.userRatingCount === "number" ? place.userRatingCount : null,
    category: place.primaryTypeDisplayName?.text ?? null,
    priceRange: place.priceLevel ? (PRICE_LEVEL_LABELS[place.priceLevel] ?? null) : null,
    plusCode: place.plusCode?.compoundCode ?? place.plusCode?.globalCode ?? null,
    hours: resolveOpeningHours(place),
    photoCount: place.photos?.length ? String(place.photos.length) : null,
    waChecked: Boolean(whatsapp),
  };
}

/** Adapt Google Places API reviews into `KosReviewsPayload` (Google caps at 5 reviews). */
export function adaptGmapsReviews(place: GmapsPlace, limit: number): KosReviewsPayload {
  const rawReviews = Array.isArray(place.reviews) ? place.reviews : [];
  const reviews: KosReview[] = rawReviews.slice(0, limit).map((review) => ({
    author: review.authorAttribution?.displayName ?? null,
    rating: typeof review.rating === "number" ? review.rating : null,
    date: review.relativePublishTimeDescription ?? null,
    meta: "Google Maps API",
    text: review.text?.text ?? review.originalText?.text ?? null,
  }));

  return {
    rating: typeof place.rating === "number" ? place.rating : null,
    reviewCount: typeof place.userRatingCount === "number" ? place.userRatingCount : null,
    reviews,
  };
}
