/**
 * Fungsi ekstraksi & normalisasi data dari Google Maps.
 * Semua fungsi murni (tanpa DOM/browser) supaya bisa dipakai CLI & webapp.
 */

/** Normalisasi nomor telepon Indonesia ke format 08xx. */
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

/** Ambil nomor kontak dari teks bebas (kartu hasil pencarian). */
export function phoneFromText(text) {
  if (!text) return null;
  const matches = text.match(/(?:\+62|62|0)\s?8[1-9][\d\s-]{6,12}\d/g) ?? [];
  for (const m of matches) {
    const phone = normalizePhone(m);
    if (phone) return phone;
  }
  return null;
}

/** Nomor WhatsApp (format 62…) — hanya untuk nomor seluler 08xx. */
export function toWhatsApp(phone) {
  if (!phone || !phone.startsWith("08")) return null;
  return `62${phone.slice(1)}`;
}

/** Normalisasi link WhatsApp yang tersimpan di field "website" Google Maps. */
export function normalizeWhatsAppUrl(raw) {
  if (!raw) return null;
  if (!/wa\.me|api\.whatsapp\.com|whatsapp:/i.test(raw)) return null;
  return raw
    .replace(/^whatsapp:\/\//i, "https://wa.me/")
    .replace(/^http:\/\//i, "https://")
    .trim();
}

/** Koordinat tempat dari URL Google Maps (!3d<lat>!4d<lng>) atau @lat,lng. */
export function coordsFromUrl(url) {
  if (!url) return null;
  const bang = url.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (bang) return { lat: Number(bang[1]), lng: Number(bang[2]) };
  const at = url.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (at) return { lat: Number(at[1]), lng: Number(at[2]) };
  return null;
}

/** Kunci unik tempat (untuk dedupe antar kata kunci). */
export function placeKey(url) {
  const m = String(url).match(/\/maps\/place\/([^/@?]+)/);
  return m ? decodeURIComponent(m[1]).toLowerCase() : String(url).toLowerCase();
}

/** ID stabil Google Maps (hex ftid) dari URL, kalau ada. */
export function placeFtid(url) {
  const m = String(url).match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i);
  return m ? m[1] : null;
}

export function cleanName(name) {
  return String(name || "").replace(/\s+/g, " ").trim();
}

/** Baris alamat dari teks kartu hasil pencarian. */
export function addressFromCard(cardText) {
  if (!cardText) return null;
  const lines = String(cardText)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.find((line) => /^(jl\.?|jln\.?|jalan)\b/i.test(line)) ?? null;
}

/** Kategori tempat dari kartu hasil Google Maps (mis. "Kos-kosan"). */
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

/** Apakah tempat ini benar-benar kosan (bukan hotel/tower/kantor)? */
export function looksLikeKos(row) {
  const haystack = `${row.name ?? ""} ${row.category ?? ""}`.toLowerCase();
  return /kos|kost|asrama|rumah sewa|penginapan|guest house|hostel|wisma|kamar sewa/.test(
    haystack,
  );
}

/** Rapikan string alamat dari Google Maps. */
export function formatAddress(raw) {
  if (!raw) return null;
  const out = String(raw)
    .replace(/^(Alamat|Address)\s*:\s*/i, "")
    .replace(/\s*,\s*Daerah Khusus Ibukota Jakarta\s*/i, ", DKI Jakarta ")
    .replace(/\s{2,}/g, " ")
    .trim();
  return out || null;
}

/** Kecamatan dari string alamat Google Maps. */
export function areaFromAddress(address) {
  if (!address) return null;
  const match =
    address.match(/Kec(?:amatan)?\.?\s+([A-Za-z.' ]+?)(?:,|$)/i) ??
    address.match(/Kel(?:urahan)?\.?\s+([A-Za-z.' ]+?)(?:,|$)/i);
  return match ? match[1].trim().replace(/[.,]$/, "") : null;
}

/** Rating (mis. "4,7") dari teks bebas. */
export function parseRating(text) {
  if (!text) return null;
  const m = String(text).match(/(\d(?:[.,]\d)?)\s*(?:\(\d+\))?/);
  if (!m) return null;
  const value = Number(m[1].replace(",", "."));
  return Number.isFinite(value) && value >= 1 && value <= 5 ? value : null;
}

/** Jumlah ulasan (mis. "4,7(128)" atau "Ulasan (128)") dari teks. */
export function parseReviewCount(text) {
  if (!text) return null;
  const paren = String(text).match(/\((\d[\d.,]*)\)/);
  if (paren) {
    const n = Number(paren[1].replace(/[.,]/g, ""));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Bersihkan URL tempat (buang query string). */
export function cleanPlaceUrl(url) {
  return String(url || "").split("?")[0];
}
