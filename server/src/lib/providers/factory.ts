/**
 * Registry-based Factory managing `KosDataProvider` strategies.
 * Resolves the active provider from explicit caller choice or server env config,
 * applies the Caching Decorator to Google Maps API, and exposes capability metadata.
 */
import {
  KOS_PROVIDER,
  KOS_PROVIDER_RUNTIME,
  isKosProviderId,
  type KosProviderId,
  type KosProvidersInfo,
} from "@kost-finder/shared";
import { parseEnvInt } from "../env.js";
import type { JobRunner } from "../job-types.js";
import type { KosScraperService } from "../scraper-service.js";
import { CachedKosProvider, type CachedProviderOptions } from "./cached-provider.js";
import { GoogleMapsApiKosProvider } from "./gmaps-api-provider.js";
import { PuppeteerKosProvider } from "./puppeteer-provider.js";
import { ProviderUnavailableError, type KosDataProvider } from "./types.js";

export interface ProviderFactoryOptions {
  env?: NodeJS.ProcessEnv;
  scraper?: KosScraperService;
  scraperRunner?: JobRunner;
  gmapsApiProvider?: KosDataProvider;
  fetchFn?: typeof fetch;
  cacheOptions?: CachedProviderOptions;
}

const GMAPS_UNAVAILABLE_REASON =
  "GMAPS_API_KEY belum dikonfigurasi di server.";

export class KosProviderFactory {
  private readonly gmapsApiKey: string;
  private readonly configuredDefault: KosProviderId | null;
  private readonly maxPagesPerQuery: number;
  private readonly cacheTtlMs: number;
  private readonly registry = new Map<KosProviderId, KosDataProvider>();
  private readonly options: ProviderFactoryOptions;

  constructor(options: ProviderFactoryOptions = {}) {
    this.options = options;
    const env = options.env ?? process.env;
    this.gmapsApiKey = (env.GMAPS_API_KEY ?? "").trim();
    this.configuredDefault = isKosProviderId(env.KOS_PROVIDER)
      ? env.KOS_PROVIDER
      : null;
    this.maxPagesPerQuery = parseEnvInt(env.GMAPS_MAX_PAGES_PER_QUERY, 3, 1, 3);
    this.cacheTtlMs = parseEnvInt(
      env.GMAPS_CACHE_TTL_MS,
      30 * 60 * 1000,
      0,
      24 * 60 * 60 * 1000,
    );
  }

  isGmapsApiAvailable(): boolean {
    return Boolean(this.gmapsApiKey || this.options.gmapsApiProvider);
  }

  getDefaultProviderId(): KosProviderId {
    if (this.configuredDefault === KOS_PROVIDER.SCRAPER) {
      return KOS_PROVIDER.SCRAPER;
    }
    if (
      this.configuredDefault === KOS_PROVIDER.GMAPS_API &&
      this.isGmapsApiAvailable()
    ) {
      return KOS_PROVIDER.GMAPS_API;
    }
    return this.isGmapsApiAvailable()
      ? KOS_PROVIDER.GMAPS_API
      : KOS_PROVIDER.SCRAPER;
  }

  /** Validate and normalize a requested provider ID, throwing when unavailable. */
  resolveProviderId(requested?: KosProviderId): KosProviderId {
    const target = requested ?? this.getDefaultProviderId();
    if (target === KOS_PROVIDER.GMAPS_API && !this.isGmapsApiAvailable()) {
      throw new ProviderUnavailableError(
        KOS_PROVIDER.GMAPS_API,
        `Google Maps API tidak tersedia: ${GMAPS_UNAVAILABLE_REASON}`,
      );
    }
    return target;
  }

  /** Return a singleton provider strategy instance from the factory registry. */
  getProvider(requested?: KosProviderId): KosDataProvider {
    const id = this.resolveProviderId(requested);
    const existing = this.registry.get(id);
    if (existing) return existing;

    const created = this.createProvider(id);
    this.registry.set(id, created);
    return created;
  }

  /** Capability metadata safe to expose via `GET /health` (never includes secrets). */
  getAvailability(): KosProvidersInfo {
    const gmapsAvailable = this.isGmapsApiAvailable();
    return {
      defaultProvider: this.getDefaultProviderId(),
      providers: {
        [KOS_PROVIDER.GMAPS_API]: gmapsAvailable
          ? {
              id: KOS_PROVIDER.GMAPS_API,
              available: true,
              runtime: KOS_PROVIDER_RUNTIME.SERVER,
            }
          : {
              id: KOS_PROVIDER.GMAPS_API,
              available: false,
              runtime: KOS_PROVIDER_RUNTIME.SERVER,
              reason: GMAPS_UNAVAILABLE_REASON,
            },
        [KOS_PROVIDER.SCRAPER]: {
          id: KOS_PROVIDER.SCRAPER,
          available: true,
          runtime: KOS_PROVIDER_RUNTIME.SERVER,
        },
      },
    };
  }

  /** Build a `JobRunner` that dynamically dispatches each job to its selected provider. */
  createJobRunner(): JobRunner {
    return (job, ctx) => this.getProvider(job.provider).runSearchJob(job, ctx);
  }

  private createProvider(id: KosProviderId): KosDataProvider {
    if (id === KOS_PROVIDER.SCRAPER) {
      return new PuppeteerKosProvider({
        scraper: this.options.scraper,
        runner: this.options.scraperRunner,
      });
    }

    const baseProvider =
      this.options.gmapsApiProvider ??
      new GoogleMapsApiKosProvider({
        apiKey: this.gmapsApiKey,
        maxPagesPerQuery: this.maxPagesPerQuery,
        fetchFn: this.options.fetchFn,
      });

    if (this.cacheTtlMs === 0 && !this.options.cacheOptions) {
      return baseProvider;
    }

    return new CachedKosProvider(baseProvider, {
      geocodeTtlMs: this.cacheTtlMs,
      detailTtlMs: this.cacheTtlMs,
      searchTtlMs: Math.min(this.cacheTtlMs, 10 * 60 * 1000),
      ...this.options.cacheOptions,
    });
  }
}

export function createDefaultProviderFactory(
  options: ProviderFactoryOptions = {},
): KosProviderFactory {
  return new KosProviderFactory(options);
}
