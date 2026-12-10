/**
 * Typed bridge between the TypeScript server and shared JS core modules in
 * tools/kos-finder/lib (via the `kos-finder` workspace package).
 */
import {
  enrichItems,
  searchKos,
  serializeItem,
  type EnrichOptions,
  type ItemHandler,
  type ProgressHandler,
  type SearchOptions,
} from "kos-finder/pipeline";
import {
  createPage,
  geocodePlace,
  openBrowser,
  readPlaceDetails,
  readPlaceReviews,
  type GeocodeResult,
  type KosDetails,
  type KosReviewsResult,
} from "kos-finder/scraper";
import { renderMarkdown } from "kos-finder/markdown";
import { coordsFromUrl } from "kos-finder/extract";

export type ChromeBrowser = Awaited<ReturnType<typeof openBrowser>>;
export type ChromePage = Awaited<ReturnType<typeof createPage>>;

export {
  coordsFromUrl,
  createPage,
  enrichItems,
  geocodePlace,
  openBrowser,
  readPlaceDetails,
  readPlaceReviews,
  renderMarkdown,
  searchKos,
  serializeItem,
  type EnrichOptions,
  type GeocodeResult,
  type ItemHandler,
  type KosDetails,
  type KosReviewsResult,
  type ProgressHandler,
  type SearchOptions,
};
