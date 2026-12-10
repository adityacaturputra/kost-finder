import type { KosOrigin } from "./types.js";

/** Default reference origin: XL Smart Tower / XL Center, Kuningan. */
export const DEFAULT_ORIGIN: KosOrigin = {
  label: "XL Smart Tower / XL Center",
  lat: -6.2271005,
  lng: 106.8327166,
};

/** Default search keywords when looking for boarding houses (kos). */
export const DEFAULT_QUERIES: readonly string[] = [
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

/** Preset search keywords selectable in the UI. */
export const UI_PRESET_QUERIES: readonly string[] = [
  "kos",
  "kost",
  "kos putri",
  "kos putra",
  "rumah kos",
  "kos eksklusif",
  "kos murah",
  "kos harian",
  "kos bulanan",
  "asrama",
];

/** Single Source of Truth for all Kost Finder API paths (client & server). */
export const KOS_API_PATHS = {
  HEALTH: "/health",
  GEOCODE: "/api/kos/geocode",
  JOBS: "/api/kos/jobs",
  DETAIL: "/api/kos/detail",
  EXPORT: "/api/kos/export",
  job: (id: string) => `/api/kos/jobs/${encodeURIComponent(id)}`,
  jobStream: (id: string) => `/api/kos/jobs/${encodeURIComponent(id)}/stream`,
} as const;

/** Single Source of Truth for Next.js local API Route Handlers (Google Maps API mode). */
export const NEXT_KOS_API_PATHS = {
  PROVIDERS: "/api/kos/providers",
  GEOCODE: "/api/kos/geocode",
  SEARCH: "/api/kos/search",
  DETAIL: "/api/kos/detail",
} as const;
