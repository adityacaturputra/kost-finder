/**
 * Runtime-agnostic Google Places API (New) HTTP client shared by
 * Next.js Route Handlers (Vercel) and the Express backend server.
 */
import type { KosItem, KosOrigin, KosProgress } from "../types.js";
import {
  adaptGmapsPlaceToDetails,
  adaptGmapsPlaceToKosItem,
  adaptGmapsPlaceToOrigin,
  adaptGmapsReviews,
  isLikelyKosPlace,
  type GmapsPlace,
  type GmapsSearchTextResponse,
  type KosGeocodeResult,
  type KosPlaceDetails,
  type KosReviewsPayload,
} from "./adapter.js";
import { buildSearchZones } from "./grid.js";

const GMAPS_PLACES_ENDPOINT = {
  SEARCH_TEXT: "https://places.googleapis.com/v1/places:searchText",
  PLACE_DETAIL_BASE: "https://places.googleapis.com/v1/places",
} as const;

const GMAPS_FIELD_MASK = {
  GEOCODE:
    "places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri",
  ID_ONLY: "places.id",
  SEARCH: [
    "places.id",
    "places.displayName",
    "places.formattedAddress",
    "places.location",
    "places.googleMapsUri",
    "places.nationalPhoneNumber",
    "places.internationalPhoneNumber",
    "places.websiteUri",
    "places.rating",
    "places.userRatingCount",
    "places.primaryType",
    "places.primaryTypeDisplayName",
    "places.types",
    "places.priceLevel",
    "places.plusCode",
    "places.regularOpeningHours.weekdayDescriptions",
    "places.currentOpeningHours.openNow",
    "places.photos",
    "nextPageToken",
  ].join(","),
  DETAIL: [
    "id",
    "displayName",
    "formattedAddress",
    "nationalPhoneNumber",
    "internationalPhoneNumber",
    "websiteUri",
    "rating",
    "userRatingCount",
    "primaryTypeDisplayName",
    "priceLevel",
    "plusCode",
    "regularOpeningHours.weekdayDescriptions",
    "currentOpeningHours.openNow",
    "photos",
    "reviews",
  ].join(","),
} as const;

export interface GmapsPlacesClientOptions {
  apiKey: string;
  maxPagesPerQuery?: number;
  fetchFn?: typeof fetch;
}

export interface GmapsDetailInput {
  url?: string;
  placeId?: string;
  limit: number;
}

export interface GmapsDetailResult {
  details: KosPlaceDetails;
  reviews: KosReviewsPayload;
}

export interface GmapsSearchInput {
  origin: KosOrigin;
  maxDistance: number;
  queries: readonly string[];
  wideSearch?: boolean;
  signal?: AbortSignal;
  onItem?: (item: KosItem) => void;
  onProgress?: (progress: KosProgress) => void;
  onLog?: (line: string) => void;
}

export interface GmapsPlacesService {
  geocode(query: string, signal?: AbortSignal): Promise<KosGeocodeResult | null>;
  fetchDetail(input: GmapsDetailInput, signal?: AbortSignal): Promise<GmapsDetailResult>;
  searchPlaces(input: GmapsSearchInput): Promise<KosItem[]>;
}

function sanitizeApiError(message: string, apiKey: string): string {
  if (!apiKey) return message;
  return message.split(apiKey).join("[REDACTED]");
}

function extractPlaceNameFromUrl(url: string): string | null {
  const match = url.match(/\/maps\/place\/([^/@?]+)/);
  return match ? decodeURIComponent(match[1].replace(/\+/g, " ")).trim() : null;
}

export class GmapsPlacesClient implements GmapsPlacesService {
  private readonly apiKey: string;
  private readonly maxPagesPerQuery: number;
  private readonly fetchFn: typeof fetch;

  constructor(options: GmapsPlacesClientOptions) {
    this.apiKey = options.apiKey.trim();
    this.maxPagesPerQuery = Math.min(3, Math.max(1, options.maxPagesPerQuery ?? 3));
    this.fetchFn = options.fetchFn ?? fetch;
  }

  private async requestJson<T>(
    url: string,
    init: RequestInit,
    fieldMask: string,
  ): Promise<T> {
    const response = await this.fetchFn(url, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": this.apiKey,
        "X-Goog-FieldMask": fieldMask,
        ...(init.headers ?? {}),
      },
    });

    const payload = (await response.json().catch(() => null)) as
      | (T & { error?: { message?: string } })
      | null;

    if (!response.ok) {
      const rawMessage =
        payload?.error?.message ??
        `Google Places API error (HTTP ${response.status})`;
      throw new Error(sanitizeApiError(rawMessage, this.apiKey));
    }

    return (payload ?? {}) as T;
  }

  async geocode(query: string, signal?: AbortSignal): Promise<KosGeocodeResult | null> {
    const data = await this.requestJson<GmapsSearchTextResponse>(
      GMAPS_PLACES_ENDPOINT.SEARCH_TEXT,
      {
        method: "POST",
        signal,
        body: JSON.stringify({
          textQuery: query,
          languageCode: "id",
          regionCode: "ID",
          pageSize: 1,
        }),
      },
      GMAPS_FIELD_MASK.GEOCODE,
    );

    const first = data.places?.[0];
    return first ? adaptGmapsPlaceToOrigin(first) : null;
  }

  async fetchDetail(
    input: GmapsDetailInput,
    signal?: AbortSignal,
  ): Promise<GmapsDetailResult> {
    let placeId = input.placeId?.trim() || null;

    if (!placeId && input.url) {
      const placeIdFromUrl = input.url.match(/place_id:([^&/?#]+)/)?.[1];
      if (placeIdFromUrl) {
        placeId = decodeURIComponent(placeIdFromUrl);
      } else {
        const placeName = extractPlaceNameFromUrl(input.url);
        if (placeName) {
          const found = await this.requestJson<GmapsSearchTextResponse>(
            GMAPS_PLACES_ENDPOINT.SEARCH_TEXT,
            {
              method: "POST",
              signal,
              body: JSON.stringify({
                textQuery: placeName,
                languageCode: "id",
                regionCode: "ID",
                pageSize: 1,
              }),
            },
            GMAPS_FIELD_MASK.ID_ONLY,
          );
          placeId = found.places?.[0]?.id ?? null;
        }
      }
    }

    if (!placeId) {
      throw new Error("Place ID tidak ditemukan untuk mengambil detail via Google Maps API.");
    }

    const detailUrl = `${GMAPS_PLACES_ENDPOINT.PLACE_DETAIL_BASE}/${encodeURIComponent(placeId)}?languageCode=id`;
    const place = await this.requestJson<GmapsPlace>(
      detailUrl,
      { method: "GET", signal },
      GMAPS_FIELD_MASK.DETAIL,
    );

    return {
      details: adaptGmapsPlaceToDetails(place),
      reviews: adaptGmapsReviews(place, input.limit),
    };
  }

  async searchPlaces(input: GmapsSearchInput): Promise<KosItem[]> {
    const {
      origin,
      maxDistance,
      queries,
      wideSearch = false,
      signal,
      onItem,
      onProgress,
      onLog,
    } = input;
    const seenIds = new Set<string>();
    const results: KosItem[] = [];
    const zones = buildSearchZones(origin, maxDistance, wideSearch);
    const pagesPerStep =
      zones.length > 1 ? Math.min(this.maxPagesPerQuery, 2) : this.maxPagesPerQuery;
    const totalSteps = queries.length * zones.length;

    onLog?.(
      zones.length > 1
        ? `Job dimulai via Google Maps API (mode multi-titik: ${zones.length} zona)`
        : "Job dimulai via Google Maps API (Places API New)",
    );

    let stepIndex = 0;
    for (const zone of zones) {
      if (signal?.aborted) break;

      for (const query of queries) {
        if (signal?.aborted) break;
        stepIndex += 1;

        const zoneSuffix = zones.length > 1 ? ` · zona ${zone.label}` : "";
        onProgress?.({
          phase: "search",
          message: `Mencari "${query}"${zoneSuffix}`,
          queryIndex: stepIndex,
          queryTotal: totalSteps,
          found: seenIds.size,
        });
        onLog?.(`Langkah ${stepIndex}/${totalSteps}: "${query}"${zoneSuffix}`);

        let pageToken: string | undefined;
        for (let pageNum = 0; pageNum < pagesPerStep; pageNum += 1) {
          if (signal?.aborted) break;

          const body: Record<string, unknown> = {
            textQuery: query,
            languageCode: "id",
            regionCode: "ID",
            pageSize: 20,
            locationBias: {
              circle: {
                center: {
                  latitude: zone.lat,
                  longitude: zone.lng,
                },
                radius: zone.radius,
              },
            },
          };
          if (pageToken) body.pageToken = pageToken;

          const response = await this.requestJson<GmapsSearchTextResponse>(
            GMAPS_PLACES_ENDPOINT.SEARCH_TEXT,
            {
              method: "POST",
              signal,
              body: JSON.stringify(body),
            },
            GMAPS_FIELD_MASK.SEARCH,
          );

          for (const place of response.places ?? []) {
            if (signal?.aborted) break;
            if (!isLikelyKosPlace(place)) continue;
            const item = adaptGmapsPlaceToKosItem(place, origin);
            if (!item || item.distance > maxDistance) continue;
            if (seenIds.has(item.id)) continue;

            seenIds.add(item.id);
            results.push(item);
            onItem?.(item);
          }

          pageToken = response.nextPageToken;
          if (!pageToken) break;
        }
      }
    }

    if (!signal?.aborted) {
      onLog?.(`Pencarian Google Maps API selesai: ${seenIds.size} kosan`);
    }
    return results.sort((a, b) => a.distance - b.distance);
  }
}
