/**
 * Pure, zero-dependency geospatial and Google Maps normalization helpers
 * shared across Next.js Route Handlers and the Express backend.
 */
import type { KosOrigin } from "../types.js";

/** Compute distance between two coordinates in meters using the haversine formula. */
export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const earthRadiusMeters = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * earthRadiusMeters * Math.asin(Math.sqrt(a));
}

/** Normalize Indonesian phone numbers to `08xx` / `0xx` format. */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = String(raw).replace(/[^\d+]/g, "");
  if (!digits) return null;
  let num = digits;
  if (num.startsWith("+62")) num = `0${num.slice(3)}`;
  else if (num.startsWith("62")) num = `0${num.slice(2)}`;
  if (!/^0\d{7,13}$/.test(num)) return null;
  return num;
}

/** Convert an Indonesian mobile `08xx` number to WhatsApp `62…` digits. */
export function toWhatsApp(phone: string | null | undefined): string | null {
  if (!phone || !phone.startsWith("08")) return null;
  return `62${phone.slice(1)}`;
}

/** Normalize WhatsApp links stored in a Google Maps website field. */
export function normalizeWhatsAppUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (!/wa\.me|api\.whatsapp\.com|whatsapp:/i.test(raw)) return null;
  return raw
    .replace(/^whatsapp:\/\//i, "https://wa.me/")
    .replace(/^http:\/\//i, "https://")
    .trim();
}

/** Extract place coordinates from a Google Maps URL (`!3d<lat>!4d<lng>` or `@lat,lng`). */
export function coordsFromMapsUrl(url: string): { lat: number; lng: number } | null {
  if (!url) return null;
  const bang = url.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (bang) return { lat: Number(bang[1]), lng: Number(bang[2]) };
  const at = url.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (at) return { lat: Number(at[1]), lng: Number(at[2]) };
  return null;
}

/** Parse a reference origin directly from a Google Maps URL without calling any API. */
export function parseOriginFromMapsUrl(query: string): KosOrigin | null {
  if (!/^https?:\/\//i.test(query)) return null;
  const coords = coordsFromMapsUrl(query);
  if (!coords) return null;
  const labelMatch = query.match(/\/maps\/place\/([^/@?]+)/);
  return {
    label: labelMatch
      ? decodeURIComponent(labelMatch[1].replace(/\+/g, " "))
      : "Lokasi dari URL",
    lat: coords.lat,
    lng: coords.lng,
  };
}

/** Derive a deduplication key from a Google Maps URL. */
export function placeKey(url: string): string {
  const match = String(url).match(/\/maps\/place\/([^/@?]+)/);
  return match ? decodeURIComponent(match[1]).toLowerCase() : String(url).toLowerCase();
}

export function cleanName(name: string): string {
  return String(name || "").replace(/\s+/g, " ").trim();
}

/** Clean and normalize an address string returned by Google Maps. */
export function formatAddress(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const out = String(raw)
    .replace(/^(Alamat|Address)\s*:\s*/i, "")
    .replace(/\s*,\s*Daerah Khusus Ibukota Jakarta\s*/i, ", DKI Jakarta ")
    .replace(/\s{2,}/g, " ")
    .trim();
  return out || null;
}

/** Returns true if a listing looks like a boarding house (kos) rather than a hotel/office. */
export function looksLikeKos(row: {
  name?: string | null;
  category?: string | null;
}): boolean {
  const haystack = `${row.name ?? ""} ${row.category ?? ""}`.toLowerCase();
  return /kos|kost|asrama|rumah sewa|penginapan|guest house|hostel|wisma|kamar sewa/.test(
    haystack,
  );
}
