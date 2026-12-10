/**
 * Concrete Strategy: Google Places API (New) provider for the Express server.
 * Delegates HTTP calls and adaptation to the shared `GmapsPlacesClient` in `@kost-finder/shared`.
 */
import {
  GmapsPlacesClient,
  KOS_JOB_STATUS,
  KOS_PROVIDER,
  KOS_SSE_ITEM_MODE,
  type GmapsPlacesClientOptions,
  type KosJob,
} from "@kost-finder/shared";
import type { GeocodeResult } from "../core.js";
import type { JobRunContext } from "../job-types.js";
import type { KosDataProvider, KosDetailRequest, KosDetailResponse } from "./types.js";

export type GoogleMapsApiProviderOptions = GmapsPlacesClientOptions;

export class GoogleMapsApiKosProvider implements KosDataProvider {
  readonly id = KOS_PROVIDER.GMAPS_API;
  private readonly client: GmapsPlacesClient;

  constructor(options: GoogleMapsApiProviderOptions) {
    this.client = new GmapsPlacesClient(options);
  }

  geocode(query: string, signal?: AbortSignal): Promise<GeocodeResult | null> {
    return this.client.geocode(query, signal);
  }

  fetchDetail(
    request: KosDetailRequest,
    signal?: AbortSignal,
  ): Promise<KosDetailResponse> {
    return this.client.fetchDetail(request, signal);
  }

  async runSearchJob(job: KosJob, ctx: JobRunContext): Promise<void> {
    if (ctx.signal.aborted) return;

    ctx.setStatus(KOS_JOB_STATUS.SEARCHING, {
      phase: "search",
      message: "Menghubungi Google Maps API…",
      queryIndex: 0,
      queryTotal: job.queries.length,
    });

    await this.client.searchPlaces({
      origin: job.origin,
      maxDistance: job.maxDistance,
      queries: job.queries,
      wideSearch: job.wideSearch,
      signal: ctx.signal,
      onItem: (item) => ctx.upsertItem(item, KOS_SSE_ITEM_MODE.FOUND),
      onProgress: (progress) => ctx.setProgress(progress),
      onLog: (line) => ctx.pushLog(line),
    });
  }
}
