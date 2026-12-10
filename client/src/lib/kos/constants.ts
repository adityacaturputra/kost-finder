/** Client UI constants and configuration for the kos search feature. */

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
