/**
 * Jembatan bertipe antara server TypeScript dan core logic JS di
 * tools/kos-finder/lib (via workspace package `kos-finder`).
 */
import * as pipeline from "kos-finder/pipeline";
import * as scraper from "kos-finder/scraper";
import * as markdownLib from "kos-finder/markdown";
import * as constants from "kos-finder/constants";
import * as geo from "kos-finder/geo";
import type { KosItem, KosOrigin, KosReview } from "@kost-finder/shared";

export type ChromeBrowser = Awaited<ReturnType<typeof scraper.openBrowser>>;
export type ChromePage = Awaited<ReturnType<typeof scraper.createPage>>;

export interface KosDetails {
  name: string | null;
  phone: string | null;
  address: string | null;
  website: string | null;
  whatsapp: string | null;
  rating: number | null;
  reviewCount: number | null;
  category: string | null;
  priceRange: string | null;
  plusCode: string | null;
  hours: string | null;
  photoCount: string | null;
  waChecked: boolean;
}

export interface KosReviewsResult {
  rating: number | null;
  reviewCount: number | null;
  reviews: KosReview[];
}

export interface GeocodeResult {
  label: string;
  lat: number;
  lng: number;
  url: string;
  address: string | null;
}

export type ProgressHandler = (progress: Record<string, unknown>) => void;
export type ItemHandler = (item: KosItem, mode: "found" | "updated") => void;

export interface SearchOptions {
  page: ChromePage;
  origin: KosOrigin;
  queries: string[];
  zoom?: number;
  maxDistance?: number;
  includeNonKos?: boolean;
  bbox?: unknown;
  onProgress?: ProgressHandler;
  onItem?: ItemHandler;
  signal?: AbortSignal;
}

export interface EnrichOptions {
  browser: ChromeBrowser;
  items: KosItem[];
  limit?: number;
  concurrency?: number;
  onProgress?: ProgressHandler;
  signal?: AbortSignal;
}

export const searchKos = pipeline.searchKos as unknown as (
  options: SearchOptions,
) => Promise<KosItem[]>;

export const enrichItems = pipeline.enrichItems as unknown as (
  options: EnrichOptions,
) => Promise<KosItem[]>;

export const serializeItem = pipeline.serializeItem as (item: KosItem) => KosItem;

export const whatsappLink = pipeline.whatsappLink as (
  item: KosItem,
) => string | null;

export const openBrowser = scraper.openBrowser as (options?: {
  chromePath?: string;
  headless?: boolean;
}) => Promise<ChromeBrowser>;

export const createPage = scraper.createPage as (
  browser: ChromeBrowser,
) => Promise<ChromePage>;

export const readPlaceDetails = scraper.readPlaceDetails as unknown as (
  page: ChromePage,
  url: string,
) => Promise<KosDetails>;

export const readPlaceReviews = scraper.readPlaceReviews as unknown as (
  page: ChromePage,
  url: string,
  limit?: number,
) => Promise<KosReviewsResult>;

export const geocodePlace = scraper.geocodePlace as unknown as (
  page: ChromePage,
  query: string,
) => Promise<GeocodeResult | null>;

export const resolveChromePath = scraper.resolveChromePath as (
  explicitPath?: string,
) => Promise<string>;

export const renderMarkdown = markdownLib.renderMarkdown as (
  rows: KosItem[],
  meta: {
    origin: { lat: number; lng: number };
    originLabel?: string;
    maxDistance: number;
  },
) => string;

export const DEFAULT_QUERIES = constants.DEFAULT_QUERIES as string[];
export const QUERY_PRESETS = constants.QUERY_PRESETS as string[];
export const DEFAULT_ORIGIN = constants.DEFAULT_ORIGIN as KosOrigin;
export const bboxAround = constants.bboxAround;
export const formatDistance = geo.formatDistance;
export const haversineMeters = geo.haversineMeters;
