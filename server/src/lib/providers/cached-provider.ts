/**
 * Decorator Pattern: in-memory TTL cache wrapping any `KosDataProvider`.
 * Reduces repeated Google Maps API quota consumption for identical geocode,
 * detail/reviews, and search requests while preserving the exact provider contract.
 */
import {
  BoundedTtlCache,
  KOS_JOB_STATUS,
  KOS_SSE_ITEM_MODE,
  type KosItem,
  type KosJob,
  type KosProviderId,
} from "@kost-finder/shared";
import type { GeocodeResult } from "../core.js";
import type { JobRunContext } from "../job-types.js";
import type { KosDataProvider, KosDetailRequest, KosDetailResponse } from "./types.js";

export interface CachedProviderOptions {
  geocodeTtlMs?: number;
  detailTtlMs?: number;
  searchTtlMs?: number;
  maxEntries?: number;
  now?: () => number;
}

const DEFAULT_CACHE_OPTIONS = {
  GEOCODE_TTL_MS: 30 * 60 * 1000,
  DETAIL_TTL_MS: 30 * 60 * 1000,
  SEARCH_TTL_MS: 10 * 60 * 1000,
  MAX_ENTRIES: 200,
} as const;

function buildSearchCacheKey(job: KosJob): string {
  const lat = job.origin.lat.toFixed(4);
  const lng = job.origin.lng.toFixed(4);
  const mode = job.wideSearch ? "wide" : "single";
  const queries = [...job.queries]
    .map((q) => q.trim().toLowerCase())
    .sort()
    .join("|");
  return `${mode}:${lat},${lng}:${job.maxDistance}:${queries}`;
}

function buildDetailCacheKey(request: KosDetailRequest): string {
  const target = (request.placeId?.trim() || request.url?.trim() || "").toLowerCase();
  return `${target}:${request.limit}`;
}

export class CachedKosProvider implements KosDataProvider {
  readonly id: KosProviderId;
  private readonly geocodeTtlMs: number;
  private readonly detailTtlMs: number;
  private readonly searchTtlMs: number;
  private readonly geocodeCache: BoundedTtlCache<GeocodeResult | null>;
  private readonly detailCache: BoundedTtlCache<KosDetailResponse>;
  private readonly searchCache: BoundedTtlCache<KosItem[]>;

  constructor(
    private readonly inner: KosDataProvider,
    options: CachedProviderOptions = {},
  ) {
    this.id = inner.id;
    const now = options.now ?? (() => Date.now());
    const maxEntries = Math.max(10, options.maxEntries ?? DEFAULT_CACHE_OPTIONS.MAX_ENTRIES);
    this.geocodeTtlMs = options.geocodeTtlMs ?? DEFAULT_CACHE_OPTIONS.GEOCODE_TTL_MS;
    this.detailTtlMs = options.detailTtlMs ?? DEFAULT_CACHE_OPTIONS.DETAIL_TTL_MS;
    this.searchTtlMs = options.searchTtlMs ?? DEFAULT_CACHE_OPTIONS.SEARCH_TTL_MS;
    this.geocodeCache = new BoundedTtlCache(maxEntries, now);
    this.detailCache = new BoundedTtlCache(maxEntries, now);
    this.searchCache = new BoundedTtlCache(maxEntries, now);
  }

  async geocode(query: string, signal?: AbortSignal): Promise<GeocodeResult | null> {
    const key = query.trim().toLowerCase();
    const cached = this.geocodeCache.get(key);
    if (cached.hit) return cached.value ? { ...cached.value } : null;

    const result = await this.inner.geocode(query, signal);
    if (!signal?.aborted) {
      this.geocodeCache.set(key, result, this.geocodeTtlMs);
    }
    return result;
  }

  async fetchDetail(
    request: KosDetailRequest,
    signal?: AbortSignal,
  ): Promise<KosDetailResponse> {
    const key = buildDetailCacheKey(request);
    const cached = this.detailCache.get(key);
    if (cached.hit) {
      return {
        details: { ...cached.value.details },
        reviews: {
          ...cached.value.reviews,
          reviews: cached.value.reviews.reviews.map((review) => ({ ...review })),
        },
      };
    }

    const result = await this.inner.fetchDetail(request, signal);
    if (!signal?.aborted) {
      this.detailCache.set(key, result, this.detailTtlMs);
    }
    return result;
  }

  async runSearchJob(job: KosJob, ctx: JobRunContext): Promise<void> {
    const key = buildSearchCacheKey(job);
    const cached = this.searchCache.get(key);
    if (cached.hit) {
      ctx.setStatus(KOS_JOB_STATUS.SEARCHING, {
        phase: "search",
        message: "Memuat hasil dari cache server…",
        queryIndex: job.queries.length,
        queryTotal: job.queries.length,
        found: cached.value.length,
      });
      ctx.pushLog(`Cache hit (${cached.value.length} kosan — 0 kuota API terpakai)`);
      for (const item of cached.value) {
        if (ctx.signal.aborted) return;
        ctx.upsertItem({ ...item }, KOS_SSE_ITEM_MODE.FOUND);
      }
      return;
    }

    const collected = new Map<string, KosItem>();
    const wrappedCtx: JobRunContext = {
      ...ctx,
      upsertItem: (item, mode) => {
        collected.set(item.id, { ...item });
        ctx.upsertItem(item, mode);
      },
    };

    await this.inner.runSearchJob(job, wrappedCtx);

    if (!ctx.signal.aborted && collected.size > 0) {
      const sorted = [...collected.values()].sort((a, b) => a.distance - b.distance);
      this.searchCache.set(key, sorted, this.searchTtlMs);
    }
  }
}
