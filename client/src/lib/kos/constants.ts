/** Client UI constants and configuration for the kos search feature. */
import { KOS_PROVIDER, type KosProviderId } from "@kost-finder/shared";

export interface ProviderOptionMeta {
  readonly id: KosProviderId;
  readonly label: string;
  readonly shortLabel: string;
  readonly badge: string;
  readonly description: string;
}

export const PROVIDER_OPTIONS: readonly ProviderOptionMeta[] = [
  {
    id: KOS_PROVIDER.GMAPS_API,
    label: "Google Maps API",
    shortLabel: "Maps API",
    badge: "Cepat",
    description: "Places API (New) · super cepat, hemat RAM, maks 5 ulasan",
  },
  {
    id: KOS_PROVIDER.SCRAPER,
    label: "Scraper Biasa",
    shortLabel: "Scraper",
    badge: "Gratis",
    description: "Browser Puppeteer · tanpa kuota API, ulasan lebih lengkap",
  },
];

export const PROVIDER_SHORT_LABELS: Record<KosProviderId, string> = {
  [KOS_PROVIDER.GMAPS_API]: "Google Maps API",
  [KOS_PROVIDER.SCRAPER]: "Scraper",
};

export interface OriginPreset {
  readonly label: string;
  readonly value: string;
}

export const ORIGIN_PRESETS: readonly OriginPreset[] = [
  { label: "XL Smart Tower", value: "XL Center Jakarta" },
  { label: "Tebet", value: "Tebet Jakarta" },
  { label: "Kuningan", value: "Kuningan Jakarta" },
  { label: "Monas", value: "Monas Jakarta" },
  { label: "UI Depok", value: "Universitas Indonesia Depok" },
];

export const RADIUS_LIMITS = {
  MIN: 500,
  MAX: 15_000,
  STEP: 500,
  DEFAULT_LIVE: 5_000,
  DEFAULT_DEMO: 3_000,
} as const;

export const DEFAULT_SELECTED_QUERIES: readonly string[] = [
  "kos",
  "kost",
  "kos putri",
  "kos putra",
];

export const MAX_SSE_RETRIES = 5;

export const SERVER_WAKE_MESSAGES = {
  COLD_START:
    "Server sedang menyala (cold start). Tunggu indikator berubah hijau lalu coba lagi.",
  UNREACHABLE:
    "Server belum merespons dan sedang dicoba nyalakan. Tunggu indikator berubah hijau.",
  STREAM_DISCONNECTED:
    "Koneksi streaming ke server terputus. Pastikan server berjalan.",
} as const;
