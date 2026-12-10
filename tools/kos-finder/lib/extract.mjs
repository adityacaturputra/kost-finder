/**
 * Pure Google Maps data extraction and normalization helpers.
 * Zero DOM/browser dependencies so they can be shared across CLI, server, and tests.
 */

/** Normalize Indonesian phone numbers to `08xx` format. */
export function normalizePhone(raw) {
  if (!raw) return null;
  const digits = String(raw).replace(/[^\d+]/g, "");
  if (!digits) return null;
  let num = digits;
  if (num.startsWith("+62")) num = "0" + num.slice(3);
  else if (num.startsWith("62")) num = "0" + num.slice(2);
  if (!/^0\d{7,13}$/.test(num)) return null;
  return num;
}

/** Extract a contact phone number from free-form search card text. */
export function phoneFromText(text) {
  if (!text) return null;
  const matches = text.match(/(?:\+62|62|0)\s?8[1-9][\d\s-]{6,12}\d/g) ?? [];
  for (const m of matches) {
    const phone = normalizePhone(m);
    if (phone) return phone;
  }
  return null;
}

/** Convert an Indonesian mobile `08xx` number to WhatsApp `62…` format. */
export function toWhatsApp(phone) {
  if (!phone || !phone.startsWith("08")) return null;
  return `62${phone.slice(1)}`;
}

/** Normalize WhatsApp links stored in Google Maps' "website" field. */
export function normalizeWhatsAppUrl(raw) {
  if (!raw) return null;
  if (!/wa\.me|api\.whatsapp\.com|whatsapp:/i.test(raw)) return null;
  return raw
    .replace(/^whatsapp:\/\//i, "https://wa.me/")
    .replace(/^http:\/\//i, "https://")
    .trim();
}

/** Extract place coordinates from a Google Maps URL (`!3d<lat>!4d<lng>` or `@lat,lng`). */
export function coordsFromUrl(url) {
  if (!url) return null;
  const bang = url.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (bang) return { lat: Number(bang[1]), lng: Number(bang[2]) };
  const at = url.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (at) return { lat: Number(at[1]), lng: Number(at[2]) };
  return null;
}

/** Derive a unique deduplication key for a place across queries. */
export function placeKey(url) {
  const m = String(url).match(/\/maps\/place\/([^/@?]+)/);
  return m ? decodeURIComponent(m[1]).toLowerCase() : String(url).toLowerCase();
}

/** Extract Google Maps' stable hex ftid identifier from a URL, if present. */
export function placeFtid(url) {
  const m = String(url).match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i);
  return m ? m[1] : null;
}

export function cleanName(name) {
  return String(name || "").replace(/\s+/g, " ").trim();
}

/** Extract the address line from a Google Maps search card text block. */
export function addressFromCard(cardText) {
  if (!cardText) return null;
  const lines = String(cardText)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.find((line) => /^(jl\.?|jln\.?|jalan)\b/i.test(line)) ?? null;
}

/** Extract the place category from a Google Maps search card (e.g., "Kos-kosan"). */
export function categoryFromCard(cardText, name) {
  if (!cardText) return null;
  const lines = String(cardText)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((line) => line !== name);
  const known =
    /^(kos-kosan|kos|kost|asrama|rumah sewa|rumah kos|penginapan|guest house|hostel|wisma|hunian|apartemen|hotel|residence|rusun)\b/i;
  const line = lines.find((item) => known.test(item)) ?? null;
  return line ? (line.split("·")[0] || "").trim() : null;
}

/** Returns true if a listing looks like a boarding house (kos) rather than a hotel/office. */
export function looksLikeKos(row) {
  const haystack = `${row.name ?? ""} ${row.category ?? ""}`.toLowerCase();
  return /kos|kost|asrama|rumah sewa|penginapan|guest house|hostel|wisma|kamar sewa/.test(
    haystack,
  );
}

/** Clean and normalize an address string returned by Google Maps. */
export function formatAddress(raw) {
  if (!raw) return null;
  const out = String(raw)
    .replace(/^(Alamat|Address)\s*:\s*/i, "")
    .replace(/\s*,\s*Daerah Khusus Ibukota Jakarta\s*/i, ", DKI Jakarta ")
    .replace(/\s{2,}/g, " ")
    .trim();
  return out || null;
}

/** Extract the subdistrict (kecamatan) name from a Google Maps address string. */
export function areaFromAddress(address) {
  if (!address) return null;
  const match =
    address.match(/Kec(?:amatan)?\.?\s+([A-Za-z.' ]+?)(?:,|$)/i) ??
    address.match(/Kel(?:urahan)?\.?\s+([A-Za-z.' ]+?)(?:,|$)/i);
  return match ? match[1].trim().replace(/[.,]$/, "") : null;
}

/** Parse a numeric rating (e.g., "4,7") from free-form text. */
export function parseRating(text) {
  if (!text) return null;
  const m = String(text).match(/(\d(?:[.,]\d)?)\s*(?:\(\d+\))?/);
  if (!m) return null;
  const value = Number(m[1].replace(",", "."));
  return Number.isFinite(value) && value >= 1 && value <= 5 ? value : null;
}

/** Parse review count (e.g., "4,7(128)" or "Ulasan (128)") from text. */
export function parseReviewCount(text) {
  if (!text) return null;
  const paren = String(text).match(/\((\d[\d.,]*)\)/);
  if (paren) {
    const n = Number(paren[1].replace(/[.,]/g, ""));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Strip tracking query params from a Google Maps place URL while preserving identity params (`cid`, `q`, `query_place_id`, `ftid`). */
export function cleanPlaceUrl(url) {
  const raw = String(url || "");
  if (!raw) return "";
  try {
    const parsed = new URL(raw);
    const hasIdentityQuery =
      parsed.searchParams.has("cid") ||
      parsed.searchParams.has("q") ||
      parsed.searchParams.has("query_place_id") ||
      parsed.searchParams.has("ftid");
    if (hasIdentityQuery) {
      for (const tracking of ["g_mp", "entry", "g_ep"]) {
        parsed.searchParams.delete(tracking);
      }
      return parsed.toString();
    }
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return raw.split("?")[0];
  }
}
