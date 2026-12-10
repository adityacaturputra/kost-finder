import { KOS_JOB_STATUS, type KosJob } from "@kost-finder/shared";

/** Format distance in meters into a short label (`300 m` or `1.25 km`). */
export function formatDistance(meters: number, kmDecimals = 2): string {
  if (!Number.isFinite(meters) || meters < 0) return "0 m";
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(kmDecimals)} km`;
}

/** Format decimal rating using an Indonesian comma separator (`4,7`). */
export function formatRating(rating: number): string {
  return rating.toFixed(1).replace(".", ",");
}

/** Clamp rounded star count to `0..5` so `String.repeat` never throws. */
export function clampStarCount(rating: number): number {
  if (!Number.isFinite(rating)) return 0;
  return Math.max(0, Math.min(5, Math.round(rating)));
}

/** Deterministically compute job progress bar percentage (0–100). */
export function computeJobProgressPercent(job: KosJob): number {
  if (job.status === KOS_JOB_STATUS.DONE) {
    return 100;
  }

  const { progress } = job;
  if (
    job.status === KOS_JOB_STATUS.ENRICHING &&
    progress.total &&
    progress.total > 0
  ) {
    return Math.min(
      99,
      Math.round(35 + ((progress.done ?? 0) / progress.total) * 65),
    );
  }

  if (
    job.status === KOS_JOB_STATUS.SEARCHING &&
    progress.queryTotal &&
    progress.queryTotal > 0
  ) {
    return Math.min(
      35,
      Math.round(((progress.queryIndex ?? 0) / progress.queryTotal) * 35),
    );
  }

  return 5;
}
