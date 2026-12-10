declare module "kos-finder/pipeline" {
  import type { Browser, Page } from "puppeteer-core";
  import type { KosItem, KosOrigin, KosSseItemMode } from "@kost-finder/shared";

  export type ProgressHandler = (progress: Record<string, unknown>) => void;
  export type ItemHandler = (item: KosItem, mode: KosSseItemMode) => void;

  export interface SearchOptions {
    page: Page;
    origin: KosOrigin;
    queries: readonly string[];
    zoom?: number;
    maxDistance?: number;
    includeNonKos?: boolean;
    bbox?: unknown;
    onProgress?: ProgressHandler;
    onItem?: ItemHandler;
    signal?: AbortSignal;
  }

  export interface EnrichOptions {
    browser: Browser;
    items: KosItem[];
    limit?: number;
    concurrency?: number;
    onProgress?: ProgressHandler;
    signal?: AbortSignal;
  }

  export function searchKos(options: SearchOptions): Promise<KosItem[]>;
  export function enrichItems(options: EnrichOptions): Promise<KosItem[]>;
  export function serializeItem(item: KosItem): KosItem;
  export function whatsappLink(item: KosItem): string | null;
}

declare module "kos-finder/scraper" {
  import type { Browser, Page } from "puppeteer-core";
  import type { KosReview } from "@kost-finder/shared";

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

  export function resolveChromePath(explicitPath?: string): Promise<string>;
  export function openBrowser(options?: {
    chromePath?: string;
    headless?: boolean;
  }): Promise<Browser>;
  export function createPage(browser: Browser): Promise<Page>;
  export function readPlaceDetails(page: Page, url: string): Promise<KosDetails>;
  export function readPlaceReviews(
    page: Page,
    url: string,
    limit?: number,
  ): Promise<KosReviewsResult>;
  export function geocodePlace(
    page: Page,
    query: string,
  ): Promise<GeocodeResult | null>;
}

declare module "kos-finder/markdown" {
  import type { KosItem } from "@kost-finder/shared";

  export function renderMarkdown(
    rows: readonly KosItem[],
    meta: {
      origin: { lat: number; lng: number };
      originLabel?: string;
      maxDistance: number;
    },
  ): string;
}

declare module "kos-finder/extract" {
  export function coordsFromUrl(url: string): { lat: number; lng: number } | null;
}
