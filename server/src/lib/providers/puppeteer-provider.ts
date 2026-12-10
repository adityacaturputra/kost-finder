/**
 * Concrete Strategy: Puppeteer-based Google Maps scraper provider.
 * Wraps the existing low-memory Puppeteer pipeline (`runner.ts` + `scraper-service.ts`).
 */
import { KOS_PROVIDER, type KosJob } from "@kost-finder/shared";
import type { GeocodeResult } from "../core.js";
import type { JobRunContext, JobRunner } from "../job-types.js";
import { runKosJob } from "../runner.js";
import {
  createDefaultScraperService,
  type KosScraperService,
} from "../scraper-service.js";
import type { KosDataProvider, KosDetailRequest, KosDetailResponse } from "./types.js";

export interface PuppeteerProviderOptions {
  scraper?: KosScraperService;
  runner?: JobRunner;
}

export class PuppeteerKosProvider implements KosDataProvider {
  readonly id = KOS_PROVIDER.SCRAPER;
  private readonly scraper: KosScraperService;
  private readonly runner: JobRunner;

  constructor(options: PuppeteerProviderOptions = {}) {
    this.scraper = options.scraper ?? createDefaultScraperService();
    this.runner = options.runner ?? runKosJob;
  }

  geocode(query: string): Promise<GeocodeResult | null> {
    return this.scraper.geocode(query);
  }

  fetchDetail(request: KosDetailRequest): Promise<KosDetailResponse> {
    const url = request.url?.trim();
    if (!url || !/^https?:\/\//i.test(url)) {
      return Promise.reject(new Error("url tidak valid."));
    }
    return this.scraper.detail(url, request.limit);
  }

  runSearchJob(job: KosJob, ctx: JobRunContext): Promise<void> {
    return this.runner(job, ctx);
  }
}
