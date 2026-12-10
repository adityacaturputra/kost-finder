import type { Response } from "express";

/** Relative paths mounted under the `/api/kos` router. */
export const KOS_ROUTER_PATHS = {
  JOBS: "/jobs",
  JOB_BY_ID: "/jobs/:id",
  JOB_STREAM: "/jobs/:id/stream",
  GEOCODE: "/geocode",
  DETAIL: "/detail",
  EXPORT: "/export",
} as const;

export const HTTP_ERROR_MESSAGES = {
  JOB_NOT_FOUND: "Job tidak ditemukan (mungkin sudah kedaluwarsa).",
  INVALID_ORIGIN: "origin.lat / origin.lng tidak valid.",
  INVALID_PROVIDER: "Provider tidak valid (gunakan 'gmaps_api' atau 'scraper').",
  QUERY_REQUIRED: "Query tempat wajib diisi.",
  PLACE_NOT_FOUND: "Tempat tidak ditemukan di Google Maps.",
  INVALID_URL: "url atau placeId tidak valid.",
  EMPTY_EXPORT: "Tidak ada data untuk diexport.",
} as const;

/** Safely extract a string error message from an `unknown` value. */
export function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Send a standardized JSON error response. */
export function sendJsonError(
  res: Response,
  statusCode: number,
  error: string,
): void {
  res.status(statusCode).json({ success: false, error });
}
