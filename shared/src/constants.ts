import type { KosOrigin } from "./types.js";

/** Titik acuan default: XL Smart Tower / XL Center, Kuningan. */
export const DEFAULT_ORIGIN: KosOrigin = {
  label: "XL Smart Tower / XL Center",
  lat: -6.2271005,
  lng: 106.8327166,
};

/** Kata kunci default saat mencari kosan. */
export const DEFAULT_QUERIES: string[] = [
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

/** Kata kunci preset yang bisa dipilih di UI. */
export const UI_PRESET_QUERIES: string[] = [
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
