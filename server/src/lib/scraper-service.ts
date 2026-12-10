import { acquireBrowser, releaseBrowser } from "./browser.js";
import {
  createPage,
  geocodePlace,
  readPlaceDetails,
  readPlaceReviews,
  type ChromePage,
  type GeocodeResult,
  type KosDetails,
  type KosReviewsResult,
} from "./core.js";

export interface KosScraperService {
  geocode: (query: string) => Promise<GeocodeResult | null>;
  detail: (
    url: string,
    limit: number,
  ) => Promise<{ details: KosDetails; reviews: KosReviewsResult }>;
}

/** Run an operation on a single Puppeteer tab and always release resources in `finally`. */
async function withManagedPage<T>(fn: (page: ChromePage) => Promise<T>): Promise<T> {
  const browser = await acquireBrowser();
  let page: ChromePage | null = null;
  try {
    page = await createPage(browser);
    return await fn(page);
  } finally {
    await page?.close().catch(() => {});
    releaseBrowser();
  }
}

export function createDefaultScraperService(): KosScraperService {
  return {
    geocode(query: string) {
      return withManagedPage((page) => geocodePlace(page, query));
    },
    detail(url: string, limit: number) {
      return withManagedPage(async (page) => {
        const details = await readPlaceDetails(page, url);
        const reviews = await readPlaceReviews(page, url, limit);
        return { details, reviews };
      });
    },
  };
}
