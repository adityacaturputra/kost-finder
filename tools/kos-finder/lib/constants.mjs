/**
 * Konstanta & konfigurasi default untuk kos-finder.
 * Dipakai bersama oleh CLI (find-kos.mjs) dan webapp (API route Next.js).
 */

/** Titik acuan default: XL Smart Tower / XL Center, Kuningan. */
export const DEFAULT_ORIGIN = {
  label: "XL Smart Tower / XL Center (Jl. H.R. Rasuna Said, Kuningan)",
  lat: -6.2271005,
  lng: 106.8327166,
};

/** Kata kunci default saat mencari kosan. */
export const DEFAULT_QUERIES = [
  "kos",
  "kost",
  "kos putri",
  "kos putra",
  "rumah kos",
  "kos eksklusif",
  "kos murah",
  "kos harian",
  "kos Tebet",
  "kos Setiabudi",
  "kos Kuningan",
  "kos Karet",
  "kos Menteng Dalam",
];

/** Kata kunci yang bisa dipilih di UI. */
export const QUERY_PRESETS = [
  "kos",
  "kost",
  "kos putri",
  "kos putra",
  "rumah kos",
  "kos eksklusif",
  "kos murah",
  "kos harian",
  "kos bulanan",
  "kos dekat kampus",
  "kos dekat MRT",
  "asrama",
];

/** Bounding box default (Kuningan/Setiabudi → Tebet). */
export const DEFAULT_BBOX = {
  north: -6.205,
  south: -6.252,
  west: 106.815,
  east: 106.876,
};

/** Batas wilayah bila origin bukan Jakarta (dibuat dinamis dari radius). */
export function bboxAround(lat, lng, radiusMeters) {
  const dLat = radiusMeters / 111320;
  const dLng = radiusMeters / (111320 * Math.cos((lat * Math.PI) / 180));
  return {
    north: lat + dLat,
    south: lat - dLat,
    west: lng - dLng,
    east: lng + dLng,
  };
}

export const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Batas waktu keras untuk satu promise (anti-hang). */
export function withTimeout(promise, ms, fallback) {
  let timer;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(fallback), ms);
    }),
  ]);
}
