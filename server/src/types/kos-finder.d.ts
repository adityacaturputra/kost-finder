declare module "kos-finder/pipeline" {
  export function searchKos(options: Record<string, unknown>): Promise<unknown[]>;
  export function enrichItems(options: Record<string, unknown>): Promise<unknown[]>;
  export function serializeItem<T>(item: T): T;
  export function whatsappLink(item: unknown): string | null;
}

declare module "kos-finder/scraper" {
  import type { Browser, Page } from "puppeteer-core";
  export function resolveChromePath(explicitPath?: string): Promise<string>;
  export function openBrowser(options?: {
    chromePath?: string;
    headless?: boolean;
  }): Promise<Browser>;
  export function createPage(browser: Browser): Promise<Page>;
  export function readPlaceDetails(
    page: Page,
    url: string,
  ): Promise<Record<string, unknown>>;
  export function readPlaceReviews(
    page: Page,
    url: string,
    limit?: number,
  ): Promise<Record<string, unknown>>;
  export function geocodePlace(
    page: Page,
    query: string,
  ): Promise<Record<string, unknown> | null>;
}

declare module "kos-finder/markdown" {
  export function renderMarkdown(
    rows: unknown[],
    meta: {
      origin: { lat: number; lng: number };
      originLabel?: string;
      maxDistance: number;
    },
  ): string;
}

declare module "kos-finder/constants" {
  export const DEFAULT_QUERIES: string[];
  export const QUERY_PRESETS: string[];
  export const DEFAULT_ORIGIN: { label: string; lat: number; lng: number };
  export function bboxAround(
    lat: number,
    lng: number,
    radiusMeters: number,
  ): { north: number; south: number; west: number; east: number };
}

declare module "kos-finder/geo" {
  export function formatDistance(meters: number): string;
  export function haversineMeters(
    lat1: number,
    lng1: number,
    lat2: number,
    lng2: number,
  ): number;
}
