/**
 * Default constants and configuration for kos-finder.
 * Shared between the CLI (find-kos.mjs) and Express backend server.
 */

/** Default reference origin: XL Smart Tower / XL Center, Kuningan. */
export const DEFAULT_ORIGIN = {
  label: "XL Smart Tower / XL Center (Jl. H.R. Rasuna Said, Kuningan)",
  lat: -6.2271005,
  lng: 106.8327166,
};

/** Default search keywords when looking for boarding houses (kos). */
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

/** Preset search keywords selectable in the CLI and UI. */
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

/** Default bounding box (Kuningan/Setiabudi to Tebet). */
export const DEFAULT_BBOX = {
  north: -6.205,
  south: -6.252,
  west: 106.815,
  east: 106.876,
};

/** Compute a dynamic bounding box from a radius for custom origins. */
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

/** Wait `ms` milliseconds, resolving immediately if `signal` is aborted. */
export function sleep(ms, signal = null) {
  if (signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    timer.unref?.();
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** Enforce a hard timeout on a promise (anti-hang and safe against late rejections). */
export function withTimeout(promise, ms, fallback) {
  let timer;
  const safePromise = Promise.resolve(promise).catch(() => fallback);
  return Promise.race([
    safePromise.finally(() => clearTimeout(timer)),
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(fallback), ms);
      timer.unref?.();
    }),
  ]);
}
