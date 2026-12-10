/**
 * Decorator Pattern: bounded in-memory TTL/LRU cache for `GmapsPlacesService`.
 * Shared by Next.js Route Handlers and the Express server to conserve API quota.
 */
import type { KosItem } from "../types.js";
import type { KosGeocodeResult } from "./adapter.js";
import type {
  GmapsDetailInput,
  GmapsDetailResult,
  GmapsPlacesService,
  GmapsSearchInput,
} from "./client.js";

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export interface GmapsCacheOptions {
  geocodeTtlMs?: number;
  detailTtlMs?: number;
  searchTtlMs?: number;
  maxEntries?: number;
  now?: () => number;
}

const DEFAULT_CACHE = {
  GEOCODE_TTL_MS: 30 * 60 * 1000,
  DETAIL_TTL_MS: 30 * 60 * 1000,
  SEARCH_TTL_MS: 10 * 60 * 1000,
  MAX_ENTRIES: 200,
} as const;

export class BoundedTtlCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();

  constructor(
    private readonly maxEntries: number,
    private readonly now: () => number,
  ) {}

  get(key: string): { hit: true; value: T } | { hit: false } {
    const entry = this.store.get(key);
    if (!entry) return { hit: false };
    if (entry.expiresAt <= this.now()) {
      this.store.delete(key);
      return { hit: false };
    }
    this.store.delete(key);
    this.store.set(key, entry);
    return { hit: true, value: entry.value };
  }

  set(key: string, value: T, ttlMs: number): void {
    if (ttlMs <= 0) return;
    if (this.store.has(key)) this.store.delete(key);
    while (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey === undefined) break;
      this.store.delete(oldestKey);
    }
    this.store.set(key, { value, expiresAt: this.now() + ttlMs });
  }
}

function buildSearchKey(input: GmapsSearchInput): string {
  const lat = input.origin.lat.toFixed(4);
  const lng = input.origin.lng.toFixed(4);
  const mode = input.wideSearch ? "wide" : "single";
  const queries = [...input.queries]
    .map((q) => q.trim().toLowerCase())
    .sort()
    .join("|");
  return `${mode}:${lat},${lng}:${input.maxDistance}:${queries}`;
}

function buildDetailKey(input: GmapsDetailInput): string {
  const target = (input.placeId?.trim() || input.url?.trim() || "").toLowerCase();
  return `${target}:${input.limit}`;
}

export class CachedGmapsPlacesService implements GmapsPlacesService {
  private readonly geocodeTtlMs: number;
  private readonly detailTtlMs: number;
  private readonly searchTtlMs: number;
  private readonly geocodeCache: BoundedTtlCache<KosGeocodeResult | null>;
  private readonly detailCache: BoundedTtlCache<GmapsDetailResult>;
  private readonly searchCache: BoundedTtlCache<KosItem[]>;

  constructor(
    private readonly inner: GmapsPlacesService,
    options: GmapsCacheOptions = {},
  ) {
    const now = options.now ?? (() => Date.now());
    const maxEntries = Math.max(10, options.maxEntries ?? DEFAULT_CACHE.MAX_ENTRIES);
    this.geocodeTtlMs = options.geocodeTtlMs ?? DEFAULT_CACHE.GEOCODE_TTL_MS;
    this.detailTtlMs = options.detailTtlMs ?? DEFAULT_CACHE.DETAIL_TTL_MS;
    this.searchTtlMs = options.searchTtlMs ?? DEFAULT_CACHE.SEARCH_TTL_MS;
    this.geocodeCache = new BoundedTtlCache(maxEntries, now);
    this.detailCache = new BoundedTtlCache(maxEntries, now);
    this.searchCache = new BoundedTtlCache(maxEntries, now);
  }

  async geocode(query: string, signal?: AbortSignal): Promise<KosGeocodeResult | null> {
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
    input: GmapsDetailInput,
    signal?: AbortSignal,
  ): Promise<GmapsDetailResult> {
    const key = buildDetailKey(input);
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

    const result = await this.inner.fetchDetail(input, signal);
    if (!signal?.aborted) {
      this.detailCache.set(key, result, this.detailTtlMs);
    }
    return result;
  }

  async searchPlaces(input: GmapsSearchInput): Promise<KosItem[]> {
    const key = buildSearchKey(input);
    const cached = this.searchCache.get(key);
    if (cached.hit) {
      input.onProgress?.({
        phase: "search",
        message: "Memuat hasil dari cache…",
        queryIndex: input.queries.length,
        queryTotal: input.queries.length,
        found: cached.value.length,
      });
      input.onLog?.(`Cache hit (${cached.value.length} kosan — 0 kuota API terpakai)`);
      for (const item of cached.value) {
        if (input.signal?.aborted) break;
        input.onItem?.({ ...item });
      }
      return cached.value.map((item) => ({ ...item }));
    }

    const items = await this.inner.searchPlaces(input);
    if (!input.signal?.aborted && items.length > 0) {
      this.searchCache.set(
        key,
        items.map((item) => ({ ...item })),
        this.searchTtlMs,
      );
    }
    return items;
  }
}
