import type { KosJob, KosProviderId } from "@kost-finder/shared";
import type { GeocodeResult, KosDetails, KosReviewsResult } from "../core.js";
import type { JobRunContext } from "../job-types.js";

/** Request shape for fetching place details and reviews across providers. */
export interface KosDetailRequest {
  url?: string;
  placeId?: string;
  limit: number;
}

/** Normalized detail + reviews payload returned by any provider. */
export interface KosDetailResponse {
  details: KosDetails;
  reviews: KosReviewsResult;
}

/** Strategy interface implemented by all kos data providers (Scraper, Google Maps API, Decorators). */
export interface KosDataProvider {
  readonly id: KosProviderId;
  geocode(query: string, signal?: AbortSignal): Promise<GeocodeResult | null>;
  fetchDetail(
    request: KosDetailRequest,
    signal?: AbortSignal,
  ): Promise<KosDetailResponse>;
  runSearchJob(job: KosJob, ctx: JobRunContext): Promise<void>;
}

/** Raised when a caller explicitly requests a provider that is not configured or unavailable. */
export class ProviderUnavailableError extends Error {
  readonly statusCode: number;
  readonly providerId: KosProviderId;

  constructor(providerId: KosProviderId, message: string, statusCode = 400) {
    super(message);
    this.name = "ProviderUnavailableError";
    this.providerId = providerId;
    this.statusCode = statusCode;
  }
}
